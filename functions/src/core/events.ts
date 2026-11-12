/**
 * Events in the database (R-07). One event is current (owner decision, 7 Nov 2026); Super Admin
 * edits one event at a time, their working event, which defaults to the current one. Content
 * operations write to `eventForActor`; help requests always belong to the current event.
 */
import { isSuperAdmin, type Actor } from '@isf/shared';
import { one, type Sql } from './db';
import { failedPrecondition, notFound } from './errors';

export interface EventRecord {
  id: string;
  name: string;
  organiser: string;
  host: string;
  timezone: string;
  /** `YYYY-MM-DD` (IST calendar days) */
  scheduleFrom: string;
  startDate: string;
  endDate: string;
  preEventLabel: string | null;
  edition: string | null;
  tagline: string | null;
  websiteUrl: string | null;
  registrationUrl: string | null;
  status: 'draft' | 'published' | 'archived';
  isCurrent: boolean;
}

const SELECT = `select id, name, organiser, host, timezone, schedule_from::text as schedule_from, start_date::text as start_date,
  end_date::text as end_date, pre_event_label, edition, tagline, website_url, registration_url, status, is_current from public.events`;

interface EventRow {
  id: string;
  name: string;
  organiser: string;
  host: string;
  timezone: string;
  schedule_from: string;
  start_date: string;
  end_date: string;
  pre_event_label: string | null;
  edition: string | null;
  tagline: string | null;
  website_url: string | null;
  registration_url: string | null;
  status: EventRecord['status'];
  is_current: boolean;
}

const toEvent = (r: EventRow): EventRecord => ({
  id: r.id,
  name: r.name,
  organiser: r.organiser,
  host: r.host,
  timezone: r.timezone,
  scheduleFrom: r.schedule_from,
  startDate: r.start_date,
  endDate: r.end_date,
  preEventLabel: r.pre_event_label,
  edition: r.edition,
  tagline: r.tagline,
  websiteUrl: r.website_url,
  registrationUrl: r.registration_url,
  status: r.status,
  isCurrent: r.is_current,
});

export async function loadEvent(sql: Sql, id: string): Promise<EventRecord> {
  const r = await one<EventRow>(sql, `${SELECT} where id = $1`, [id]);
  if (!r) throw notFound('This event could not be found.');
  return toEvent(r);
}

export async function currentEvent(sql: Sql): Promise<EventRecord> {
  const r = await one<EventRow>(sql, `${SELECT} where is_current`);
  if (!r)
    throw failedPrecondition('No event is marked as current. Ask a Super Admin to choose one.', 'no-current-event');
  return toEvent(r);
}

/** The event an operation by `actor` works on: Super Admin's working event, otherwise the current one. */
export async function eventForActor(sql: Sql, actor: Pick<Actor, 'uid' | 'role'>): Promise<EventRecord> {
  if (isSuperAdmin(actor)) {
    const r = await one<EventRow>(
      sql,
      `${SELECT} where id = (select working_event_id from public.profiles where id = $1::uuid)`,
      [actor.uid],
    );
    if (r) return toEvent(r);
  }
  return currentEvent(sql);
}
