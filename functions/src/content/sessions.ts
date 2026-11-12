import {
  canPublishContent,
  FUNCTION_NAMES,
  isWithinScheduleWindow,
  publishSessionInput,
  ROLES,
  withdrawSessionInput,
  type PublishResponse,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { eventForActor } from '../core/events';
import { failedPrecondition, invalidArgument, notFound, permissionDenied } from '../core/errors';
import { broadcastToRoles } from './broadcast';
import { refreshHelpdeskPack } from './helpdeskPack';
import { recordPublication } from './history';

interface SessionDraftRow {
  id: string;
  title: string;
  description: string;
  start_at: Date;
  end_at: Date;
  time_confirmed: boolean;
  venue_id: string | null;
  track: string | null;
  is_tentative: boolean;
  kind: string | null;
  audience_categories: string[] | null;
}

interface SessionRow {
  id: string;
  title: string;
  start_at: Date;
  end_at: Date;
  venue_id: string | null;
  publication_status: string;
  version: number;
  event_id: string;
}

const ms = (d: Date) => new Date(d).getTime();
const dayLabel = (key: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${key}T00:00:00Z`),
  );

/**
 * Publish a session draft (§15.2): validate dates, times and venue, update
 * the authoritative session record, keep the change history and notify
 * everyone when a published time or venue changed. The draft ID is the
 * session ID, so editing a published session means drafting under its ID.
 */
export const publishSession = callable(FUNCTION_NAMES.publishSession, publishSessionInput, async ({ actor, data }) => {
  if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can publish the schedule.');

  const result = await db().transaction(async (tx) => {
    const d = await one<SessionDraftRow>(tx, `select * from public.session_drafts where id = $1 for update`, [
      data.draftId,
    ]);
    if (!d) throw notFound('This draft no longer exists.');
    const startAt = new Date(d.start_at);
    const endAt = new Date(d.end_at);
    if (ms(endAt) <= ms(startAt)) throw invalidArgument('End must be after start.', 'endAt');
    // The event's own days (R-07), not fixed dates.
    const event = await eventForActor(tx, actor);
    const inWindow = (t: Date) => isWithinScheduleWindow(t, event.scheduleFrom, event.endDate);
    if (!inWindow(startAt) || !inWindow(new Date(ms(endAt) - 1))) {
      throw invalidArgument(
        `Sessions must fall between ${dayLabel(event.scheduleFrom)} and ${dayLabel(event.endDate)} (IST) for ${event.name}.`,
        'startAt',
      );
    }
    let venueName: string | null = null;
    if (d.venue_id) {
      const venue = await one<{ name: string; published: boolean }>(
        tx,
        `select name, published from public.venues where id = $1 and event_id = $2`,
        [d.venue_id, event.id],
      );
      if (!venue) throw invalidArgument('Choose an existing venue.', 'venueId');
      if (!venue.published) {
        throw failedPrecondition('Publish the venue before using it in the schedule.', 'venue_unpublished');
      }
      venueName = venue.name;
    }
    const prev = await one<SessionRow>(tx, `select * from public.sessions where id = $1 for update`, [d.id]);
    const version = (prev?.version ?? 0) + 1;
    const significant =
      !!prev &&
      (prev.publication_status !== 'published' ||
        ms(prev.start_at) !== ms(startAt) ||
        ms(prev.end_at) !== ms(endAt) ||
        prev.venue_id !== d.venue_id);

    const session = {
      title: d.title,
      description: d.description ?? '',
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
      timeConfirmed: d.time_confirmed === true,
      venueId: d.venue_id,
      venueName,
      track: d.track,
      isTentative: d.is_tentative !== false,
      kind: d.kind ?? null,
      audienceCategories: d.audience_categories ?? [],
    };
    await tx.query(
      `insert into public.sessions (id, title, description, start_at, end_at, time_confirmed, venue_id, venue_name, track,
         is_tentative, publication_status, version, published_at, published_by, event_id, kind, audience_categories)
       values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9, $10, 'published', $11, now(), $12, $13,
         $14, $15::text[])
       on conflict (id) do update set
         title = excluded.title, description = excluded.description, start_at = excluded.start_at,
         end_at = excluded.end_at, time_confirmed = excluded.time_confirmed, venue_id = excluded.venue_id,
         venue_name = excluded.venue_name, track = excluded.track, is_tentative = excluded.is_tentative,
         publication_status = 'published', version = excluded.version, published_at = now(),
         published_by = excluded.published_by, kind = excluded.kind,
         audience_categories = excluded.audience_categories, updated_at = now()`,
      [
        d.id,
        session.title,
        session.description,
        session.startAt,
        session.endAt,
        session.timeConfirmed,
        session.venueId,
        venueName,
        session.track,
        session.isTentative,
        version,
        actor.uid,
        event.id,
        session.kind,
        session.audienceCategories,
      ],
    );
    await recordPublication(
      tx,
      'session',
      d.id,
      { version, action: prev ? 'updated' : 'published', snapshot: session },
      actor.uid,
    );
    // The draft was a working copy; its content now lives in the session and its history.
    await tx.query(`delete from public.session_drafts where id = $1`, [d.id]);
    await auditInTransaction(tx, {
      actor,
      action: 'session.published',
      entityType: 'session',
      entityId: d.id,
      details: { version, significantChange: significant, tentative: session.isTentative },
    });
    return { version, significant, eventId: event.id, current: event.isCurrent };
  });

  // Only the current event's audience is notified; a next event's schedule is prepared quietly.
  if (result.significant && result.current) await broadcastToRoles(ROLES, 'schedule_changed', 'session', data.draftId);
  await refreshHelpdeskPack(actor, result.eventId);
  return { id: data.draftId, version: result.version } satisfies PublishResponse;
});

/** Withdraw a published session (never deleted; hidden from everyone but Super Admin). */
export const withdrawSession = callable(
  FUNCTION_NAMES.withdrawSession,
  withdrawSessionInput,
  async ({ actor, data }) => {
    if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can withdraw sessions.');
    const result = await db().transaction(async (tx) => {
      const s = await one<SessionRow>(tx, `select * from public.sessions where id = $1 for update`, [data.sessionId]);
      if (!s) throw notFound('Session not found.');
      if (s.publication_status !== 'published') {
        throw failedPrecondition('This session is already withdrawn.', 'already_withdrawn');
      }
      const version = s.version + 1;
      await tx.query(
        `update public.sessions set publication_status = 'withdrawn', version = $2, updated_at = now() where id = $1`,
        [s.id, version],
      );
      await recordPublication(
        tx,
        'session',
        s.id,
        {
          version,
          action: 'withdrawn',
          snapshot: { title: s.title, startAt: new Date(s.start_at).toISOString(), venueId: s.venue_id },
          reason: data.reason,
        },
        actor.uid,
      );
      await auditInTransaction(tx, {
        actor,
        action: 'session.withdrawn',
        entityType: 'session',
        entityId: s.id,
        details: { version, reason: data.reason },
      });
      const current = await one<{ c: boolean }>(tx, `select is_current as c from public.events where id = $1`, [
        s.event_id,
      ]);
      return { version, eventId: s.event_id, current: current?.c === true };
    });
    if (result.current) await broadcastToRoles(ROLES, 'schedule_changed', 'session', data.sessionId);
    await refreshHelpdeskPack(actor, result.eventId);
    const version = result.version;
    return { id: data.sessionId, version } satisfies PublishResponse;
  },
);
