/**
 * Event management (R-07): events live in public.events; one is current (owner decision,
 * 7 Nov 2026). Super Admin only. A new event can be created, filled, published and made current
 * without a code change; "clone" copies the previous event's reusable content as drafts (HDP-15).
 */
import {
  canPublishContent,
  createEventInput,
  FUNCTION_NAMES,
  setCurrentEventInput,
  setWorkingEventInput,
  updateEventInput,
  type Actor,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one, type Sql } from '../core/db';
import { failedPrecondition, permissionDenied } from '../core/errors';
import { loadEvent } from '../core/events';
import { refreshHelpdeskPack } from '../content/helpdeskPack';

function requireAdmin(actor: Actor) {
  if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can manage events.');
}

/** Copies reusable content into a new event, every item as a draft (nothing published by cloning). */
async function cloneContent(tx: Sql, from: string, to: string) {
  const newId = `left($2 || '-' || id, 128)`;
  await tx.query(
    `update public.event_info t set summary = s.summary, travel_info = s.travel_info,
       accommodation_info = s.accommodation_info, helpdesk_contacts = s.helpdesk_contacts,
       safety_route = s.safety_route, emergency_guidance = s.emergency_guidance, updated_at = now()
     from public.event_info s where s.id = $1 and t.id = $2`,
    [from, to],
  );
  const faqs = await tx.query(
    `insert into public.faqs (id, question, answer, sort_order, published, status, version, event_id, audience, category,
       language, question_variants, time_sensitive, valid_until, owner_role, source_ref)
     select ${newId}, question, answer, sort_order, false, 'draft', 1, $2, audience, category, language,
       question_variants, time_sensitive, valid_until, owner_role, source_ref
     from public.faqs where event_id = $1 and status <> 'withdrawn'
     returning 1`,
    [from, to],
  );
  const items = await tx.query(
    `insert into public.helpdesk_answers (id, event_id, kind, intent, audience, category, language, text,
       question_variants, requires_lookup, time_sensitive, valid_until, owner_role, source_ref, status, version)
     select ${newId}, $2, kind, intent, audience, category, language, text, question_variants, requires_lookup,
       time_sensitive, valid_until, owner_role, source_ref, 'draft', 1
     from public.helpdesk_answers where event_id = $1 and status <> 'withdrawn'
     returning 1`,
    [from, to],
  );
  const venues = await tx.query(
    `insert into public.venues (id, name, building, room, address, coordinates, accessibility_notes, is_confirmed,
       published, event_id)
     select ${newId}, name, building, room, address, coordinates, accessibility_notes, false, false, $2
     from public.venues where event_id = $1
     returning 1`,
    [from, to],
  );
  // HDP-15: the golden set moves with the content, or the next event starts with none and its pack
  // cannot be activated in production (P6). Ids of cloned items are prefixed, so the expected
  // answer id is prefixed the same way; a question expecting something else keeps its own id.
  const golden = await tx.query(
    `insert into helpdesk.golden_questions (id, event_id, question, channel, audience, expect, answer_id)
     select id, $2, question, channel, audience, expect,
       case
         when answer_id is null then null
         when starts_with(answer_id, 'faq_') then 'faq_' || $2 || '-' || substring(answer_id from 5)
         else $2 || '-' || answer_id
       end
     from helpdesk.golden_questions where event_id = $1
     returning 1`,
    [from, to],
  );
  return {
    faqs: faqs.length,
    helpdeskItems: items.length,
    venues: venues.length,
    goldenQuestions: golden.length,
  };
}

export const createEvent = callable(FUNCTION_NAMES.createEvent, createEventInput, async ({ actor, data }) => {
  requireAdmin(actor);
  return db().transaction(async (tx) => {
    if (await one(tx, `select 1 from public.events where id = $1`, [data.id])) {
      throw failedPrecondition('An event with this id already exists.', 'event-exists');
    }
    if (data.cloneFrom) await loadEvent(tx, data.cloneFrom);
    await tx.query(
      `insert into public.events (id, name, organiser, host, schedule_from, start_date, end_date, pre_event_label,
         website_url, registration_url, status, cloned_from, edition, tagline)
       values ($1, $2, $3, $4, $5::date, $6::date, $7::date, $8, $9, $10, 'draft', $11, $12, $13)`,
      [
        data.id,
        data.name,
        data.organiser,
        data.host,
        data.scheduleFrom,
        data.startDate,
        data.endDate,
        data.preEventLabel ?? null,
        data.websiteUrl ?? null,
        data.registrationUrl ?? null,
        data.cloneFrom ?? null,
        data.edition ?? null,
        data.tagline ?? null,
      ],
    );
    const cloned = data.cloneFrom ? await cloneContent(tx, data.cloneFrom, data.id) : null;
    await auditInTransaction(tx, {
      actor,
      action: 'event.created',
      entityType: 'event',
      entityId: data.id,
      details: { clonedFrom: data.cloneFrom ?? null, ...(cloned ?? {}) },
    });
    return { id: data.id, cloned };
  });
});

export const updateEvent = callable(FUNCTION_NAMES.updateEvent, updateEventInput, async ({ actor, data }) => {
  requireAdmin(actor);
  const result = await db().transaction(async (tx) => {
    const prev = await loadEvent(tx, data.id);
    if (prev.isCurrent && data.status !== 'published') {
      throw failedPrecondition('Make another event current before un-publishing or archiving this one.', 'is-current');
    }
    await tx.query(
      `update public.events set name = $2, organiser = $3, host = $4, schedule_from = $5::date, start_date = $6::date,
         end_date = $7::date, pre_event_label = $8, website_url = $9, registration_url = $10, status = $11,
         edition = $12, tagline = $13
       where id = $1`,
      [
        data.id,
        data.name,
        data.organiser,
        data.host,
        data.scheduleFrom,
        data.startDate,
        data.endDate,
        data.preEventLabel ?? null,
        data.websiteUrl ?? null,
        data.registrationUrl ?? null,
        data.status,
        data.edition ?? null,
        data.tagline ?? null,
      ],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'event.updated',
      entityType: 'event',
      entityId: data.id,
      details: { previousStatus: prev.status, status: data.status },
    });
    return { id: data.id };
  });
  // The pack carries the event's facts.
  await refreshHelpdeskPack(actor, data.id);
  return result;
});

/** Everyone follows the current event: the app, the Help Desk (app, website, WhatsApp). */
export const setCurrentEvent = callable(
  FUNCTION_NAMES.setCurrentEvent,
  setCurrentEventInput,
  async ({ actor, data }) => {
    requireAdmin(actor);
    const result = await db().transaction(async (tx) => {
      const next = await loadEvent(tx, data.id);
      if (next.status !== 'published') {
        throw failedPrecondition('Publish the event before making it current.', 'event-not-published');
      }
      const prev = await one<{ id: string }>(tx, `select id from public.events where is_current for update`);
      if (prev?.id === data.id) return { id: data.id, previous: data.id };
      await tx.query(`update public.events set is_current = false where is_current`);
      await tx.query(`update public.events set is_current = true where id = $1`, [data.id]);
      await auditInTransaction(tx, {
        actor,
        action: 'event.made_current',
        entityType: 'event',
        entityId: data.id,
        details: { previous: prev?.id ?? null, reason: data.reason },
      });
      return { id: data.id, previous: prev?.id ?? null };
    });
    // The Help Desk needs a pack for the new current event.
    await refreshHelpdeskPack(actor, data.id);
    return result;
  },
);

/** Which event Super Admin's content screens and operations work on (null: the current one). */
export const setWorkingEvent = callable(
  FUNCTION_NAMES.setWorkingEvent,
  setWorkingEventInput,
  async ({ actor, data }) => {
    requireAdmin(actor);
    return db().transaction(async (tx) => {
      if (data.id) await loadEvent(tx, data.id);
      await tx.query(`update public.profiles set working_event_id = $2 where id = $1::uuid`, [actor.uid, data.id]);
      await auditInTransaction(tx, {
        actor,
        action: 'event.working_set',
        entityType: 'event',
        entityId: data.id ?? 'current',
        details: {},
      });
      return { id: data.id };
    });
  },
);
