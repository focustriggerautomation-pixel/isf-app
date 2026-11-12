/**
 * Content the AI Help Desk answers from (R-02, R-03): FAQs, event information with the
 * urgent-safety route, and Help Desk items. Every write goes through here so it is audited,
 * versioned and followed by a Help Desk pack rebuild (HDP-06 section 3).
 */
import {
  canPublishContent,
  canPublishHelpdeskContent,
  eventInfoInput,
  FUNCTION_NAMES,
  saveFaqInput,
  saveHelpdeskItemInput,
  withdrawHelpdeskItemInput,
  type HelpdeskItemInput,
  type PublishResponse,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one, type Row, type Sql } from '../core/db';
import { failedPrecondition, invalidArgument, notFound, permissionDenied } from '../core/errors';
import { eventForActor } from '../core/events';
import { refreshHelpdeskPack } from './helpdeskPack';
import { recordPublication } from './history';

export type Status = 'draft' | 'published' | 'withdrawn';

/** Unpublishing something that was ever published withdraws it; otherwise it stays a draft. */
const nextStatus = (publish: boolean, prev: Row | null): Status =>
  publish ? 'published' : prev && prev.status !== 'draft' ? 'withdrawn' : 'draft';

const historyAction = (status: Status, prev: Row | null) =>
  status === 'published'
    ? prev?.status === 'published'
      ? ('updated' as const)
      : ('published' as const)
    : status === 'withdrawn'
      ? ('withdrawn' as const)
      : ('drafted' as const);

/** Whether a change can alter the Help Desk pack (only published rows are in it). */
const touchesPack = (status: Status, prev: Row | null) => status === 'published' || prev?.status === 'published';

export const saveFaq = callable(FUNCTION_NAMES.saveFaq, saveFaqInput, async ({ actor, data }) => {
  if (!canPublishHelpdeskContent(actor))
    throw permissionDenied('Only Super Admin or a content approver can edit FAQs.');
  const f = data.faq;

  const result = await db().transaction(async (tx) => {
    const prev = await one<Row>(tx, `select * from public.faqs where id = $1 for update`, [data.id]);
    const status = nextStatus(f.published, prev);
    const version = Number(prev?.version ?? 0) + 1;
    // Help Desk fields the form did not send keep their stored values.
    const merged = {
      audience: f.audience ?? (prev?.audience as string[] | undefined) ?? ['public'],
      category: f.category !== undefined ? f.category : ((prev?.category as number | null) ?? null),
      questionVariants: f.questionVariants ?? (prev?.question_variants as string[] | undefined) ?? [],
      timeSensitive: f.timeSensitive ?? prev?.time_sensitive === true,
      validUntil:
        f.validUntil !== undefined
          ? f.validUntil
          : prev?.valid_until
            ? new Date(prev.valid_until as string).toISOString()
            : null,
      ownerRole: f.ownerRole !== undefined ? (f.ownerRole ?? null) : ((prev?.owner_role as string | null) ?? null),
      sourceRef: f.sourceRef !== undefined ? (f.sourceRef ?? null) : ((prev?.source_ref as string | null) ?? null),
    };
    if (merged.timeSensitive && !merged.validUntil) {
      throw invalidArgument('Time-sensitive answers need a "valid until" date', 'validUntil');
    }
    await tx.query(
      `insert into public.faqs (id, question, answer, sort_order, published, status, version, event_id, audience,
         category, question_variants, time_sensitive, valid_until, owner_role, source_ref, published_at, published_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::timestamptz, $14, $15,
         case when $6 = 'published' then now() end, case when $6 = 'published' then $16 end)
       on conflict (id) do update set
         question = excluded.question, answer = excluded.answer, sort_order = excluded.sort_order,
         published = excluded.published, status = excluded.status, version = excluded.version,
         event_id = excluded.event_id, audience = excluded.audience, category = excluded.category,
         question_variants = excluded.question_variants, time_sensitive = excluded.time_sensitive,
         valid_until = excluded.valid_until, owner_role = excluded.owner_role, source_ref = excluded.source_ref,
         published_at = coalesce(excluded.published_at, public.faqs.published_at),
         published_by = coalesce(excluded.published_by, public.faqs.published_by), updated_at = now()`,
      [
        data.id,
        f.question,
        f.answer,
        f.order,
        status === 'published',
        status,
        version,
        (await eventForActor(tx, actor)).id,
        merged.audience,
        merged.category,
        merged.questionVariants,
        merged.timeSensitive,
        merged.validUntil,
        merged.ownerRole,
        merged.sourceRef,
        actor.uid,
      ],
    );
    await recordPublication(
      tx,
      'faq',
      data.id,
      {
        version,
        action: historyAction(status, prev),
        snapshot: { question: f.question, answer: f.answer, status, ...merged },
      },
      actor.uid,
    );
    await auditInTransaction(tx, {
      actor,
      action: 'faq.saved',
      entityType: 'faq',
      entityId: data.id,
      details: { version, status },
    });
    return { version, refresh: touchesPack(status, prev) };
  });

  if (result.refresh) await refreshHelpdeskPack(actor);
  return { id: data.id, version: result.version } satisfies PublishResponse;
});

/** Event information, contacts and the urgent-safety route (R-03), for the event being edited. The fixed facts come from public.events. */
export const updateEventInfo = callable(FUNCTION_NAMES.updateEventInfo, eventInfoInput, async ({ actor, data }) => {
  if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can edit event information.');
  // undefined: keep what is stored (older forms do not send the field); empty: clear it.
  // jsonb parameters are passed as objects: postgres.js JSON-encodes them itself, so a string
  // would be stored as a JSON string (and fail the column's object/array checks).
  const english = (text: string | null | undefined) => (text === undefined ? null : text ? { en: text } : {});

  const eventId = await db().transaction(async (tx) => {
    const event = await eventForActor(tx, actor);
    // The row exists for every event (created with the event); only the editable content changes here.
    await tx.query(
      `update public.event_info set
         summary = $2, travel_info = $3, accommodation_info = $4, helpdesk_contacts = $5::jsonb,
         safety_route = coalesce($6::jsonb, safety_route),
         emergency_guidance = coalesce($7::jsonb, emergency_guidance), updated_at = now()
       where id = $1`,
      [
        event.id,
        data.summary,
        data.travelInfo ?? null,
        data.accommodationInfo ?? null,
        data.helpdeskContacts.map((c) => ({
          label: c.label,
          phone: c.phone ?? null,
          email: c.email ?? null,
          hours: c.hours ?? null,
          languages: c.languages ?? ['en'],
        })),
        english(data.safetyRoute),
        english(data.emergencyGuidance),
      ],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'event_info.updated',
      entityType: 'event_info',
      entityId: event.id,
      details: {
        contacts: data.helpdeskContacts.length,
        safetyRouteChanged: data.safetyRoute !== undefined,
        emergencyGuidanceChanged: data.emergencyGuidance !== undefined,
      },
    });
    return event.id;
  });

  await refreshHelpdeskPack(actor, eventId);
  return { id: eventId };
});

/** Insert or update one Help Desk item with its history row; returns the new version. Callers check permission. */
export async function writeHelpdeskItem(
  tx: Sql,
  w: { id: string; eventId: string; item: HelpdeskItemInput; status: Status; prev: Row | null; actorUid: string },
): Promise<number> {
  const { item: i, status, prev } = w;
  const version = Number(prev?.version ?? 0) + 1;
  await tx.query(
    `insert into public.helpdesk_answers (id, event_id, kind, intent, audience, category, text, question_variants,
       requires_lookup, time_sensitive, valid_until, owner_role, source_ref, status, version, published_at, published_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz, $12, $13, $14, $15,
       case when $14 = 'published' then now() end, case when $14 = 'published' then $16 end)
     on conflict (id) do update set
       intent = excluded.intent, audience = excluded.audience, category = excluded.category, text = excluded.text,
       question_variants = excluded.question_variants, requires_lookup = excluded.requires_lookup,
       time_sensitive = excluded.time_sensitive, valid_until = excluded.valid_until,
       owner_role = excluded.owner_role, source_ref = excluded.source_ref, status = excluded.status,
       version = excluded.version,
       published_at = coalesce(excluded.published_at, public.helpdesk_answers.published_at),
       published_by = coalesce(excluded.published_by, public.helpdesk_answers.published_by), updated_at = now()`,
    [
      w.id,
      w.eventId,
      i.kind,
      i.intent,
      i.audience,
      i.category,
      i.text ?? null,
      i.questionVariants,
      i.requiresLookup,
      i.timeSensitive,
      i.validUntil,
      i.ownerRole ?? null,
      i.sourceRef ?? null,
      status,
      version,
      w.actorUid,
    ],
  );
  await recordPublication(
    tx,
    'helpdeskAnswer',
    w.id,
    { version, action: historyAction(status, prev), snapshot: { ...i, status } },
    w.actorUid,
  );
  return version;
}

export const saveHelpdeskItem = callable(
  FUNCTION_NAMES.saveHelpdeskItem,
  saveHelpdeskItemInput,
  async ({ actor, data }) => {
    if (!canPublishHelpdeskContent(actor))
      throw permissionDenied('Only Super Admin or a content approver can edit Help Desk answers.');
    const i = data.item;

    const result = await db().transaction(async (tx) => {
      const eventId = (await eventForActor(tx, actor)).id;
      const prev = await one<Row>(tx, `select * from public.helpdesk_answers where id = $1 for update`, [data.id]);
      if (prev && prev.kind !== i.kind) throw failedPrecondition('An item cannot change its kind.', 'kind_changed');
      const status = nextStatus(i.published, prev);
      if (status === 'published' && i.kind === 'template') {
        const other = await one(
          tx,
          `select 1 from public.helpdesk_answers where kind = 'template' and status = 'published'
             and event_id = $1 and intent = $2 and language = 'en' and id <> $3`,
          [eventId, i.intent, data.id],
        );
        if (other) throw failedPrecondition('Another published template already uses this key.', 'template_taken');
      }
      const version = await writeHelpdeskItem(tx, { id: data.id, eventId, item: i, status, prev, actorUid: actor.uid });
      await auditInTransaction(tx, {
        actor,
        action: 'helpdesk_item.saved',
        entityType: 'helpdesk_answer',
        entityId: data.id,
        details: { version, status, kind: i.kind },
      });
      return { version, refresh: touchesPack(status, prev) };
    });

    if (result.refresh) await refreshHelpdeskPack(actor);
    return { id: data.id, version: result.version } satisfies PublishResponse;
  },
);

export const withdrawHelpdeskItem = callable(
  FUNCTION_NAMES.withdrawHelpdeskItem,
  withdrawHelpdeskItemInput,
  async ({ actor, data }) => {
    if (!canPublishHelpdeskContent(actor))
      throw permissionDenied('Only Super Admin or a content approver can withdraw Help Desk answers.');
    const version = await db().transaction(async (tx) => {
      const prev = await one<Row>(tx, `select * from public.helpdesk_answers where id = $1 for update`, [data.id]);
      if (!prev) throw notFound('Help Desk item not found.');
      if (prev.status !== 'published') throw failedPrecondition('This item is not published.', 'not_published');
      const version = Number(prev.version) + 1;
      await tx.query(
        `update public.helpdesk_answers set status = 'withdrawn', version = $2, updated_at = now() where id = $1`,
        [data.id, version],
      );
      await recordPublication(
        tx,
        'helpdeskAnswer',
        data.id,
        { version, action: 'withdrawn', snapshot: { intent: prev.intent, kind: prev.kind }, reason: data.reason },
        actor.uid,
      );
      await auditInTransaction(tx, {
        actor,
        action: 'helpdesk_item.withdrawn',
        entityType: 'helpdesk_answer',
        entityId: data.id,
        details: { version, reason: data.reason },
      });
      return version;
    });
    await refreshHelpdeskPack(actor);
    return { id: data.id, version } satisfies PublishResponse;
  },
);
