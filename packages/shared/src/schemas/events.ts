import { z } from 'zod';

/**
 * Events in the database (R-07). One event is current (owner decision, 7 Nov 2026). Super Admin
 * creates events (optionally cloning the previous event's content as drafts, HDP-15), publishes
 * them, marks one current and chooses which event they are editing.
 */
export const EVENT_STATUSES_DB = ['draft', 'published', 'archived'] as const;
export type EventStatus = (typeof EVENT_STATUSES_DB)[number];

const eventId = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{2,63}$/, 'Use 3–64 lower-case letters, digits, "-" or "_" (for example isf-summit-2027)');
const day = z.iso.date('Use YYYY-MM-DD');
const url = z
  .string()
  .trim()
  .regex(/^https:\/\/\S{3,300}$/, 'Use a full https:// address')
  .nullable()
  .optional();

const facts = {
  name: z.string().trim().min(3).max(120),
  organiser: z.string().trim().min(2).max(200),
  host: z.string().trim().min(2).max(200),
  /** First day sessions may be published (for example a welcome dinner the day before). */
  scheduleFrom: day,
  startDate: day,
  endDate: day,
  preEventLabel: z.string().trim().max(40).nullable().optional(),
  /** Edition name and motto shown in the app's hero (for example "Startup Jathara @ Dandakaranya"). */
  edition: z.string().trim().max(80).nullable().optional(),
  tagline: z.string().trim().max(80).nullable().optional(),
  websiteUrl: url,
  registrationUrl: url,
};

const DAY_MS = 86_400_000;
const datesOk = (v: { scheduleFrom: string; startDate: string; endDate: string }) =>
  v.scheduleFrom <= v.startDate &&
  v.startDate <= v.endDate &&
  (Date.parse(v.endDate) - Date.parse(v.scheduleFrom)) / DAY_MS <= 31;
const datesMessage = { message: 'Dates must be in order and span at most 31 days', path: ['endDate'] };

export const createEventInput = z
  .object({
    id: eventId,
    ...facts,
    /** Copy this event's FAQs, Help Desk items, venues and event information, all as drafts. */
    cloneFrom: eventId.nullable().optional(),
  })
  .refine(datesOk, datesMessage);
export type CreateEventInput = z.input<typeof createEventInput>;

export const updateEventInput = z
  .object({ id: eventId, ...facts, status: z.enum(EVENT_STATUSES_DB) })
  .refine(datesOk, datesMessage);
export type UpdateEventInput = z.input<typeof updateEventInput>;

export const setCurrentEventInput = z.object({ id: eventId, reason: z.string().trim().min(3).max(500) });
export type SetCurrentEventInput = z.infer<typeof setCurrentEventInput>;

/** null: edit the current event again. */
export const setWorkingEventInput = z.object({ id: eventId.nullable() });
export type SetWorkingEventInput = z.infer<typeof setWorkingEventInput>;

export interface EventModel {
  id: string;
  name: string;
  organiser: string;
  host: string;
  timezone: string;
  scheduleFrom: string;
  startDate: string;
  endDate: string;
  preEventLabel: string | null;
  edition: string | null;
  tagline: string | null;
  websiteUrl: string | null;
  registrationUrl: string | null;
  status: EventStatus;
  isCurrent: boolean;
}

/** The event's days for schedule tabs: `scheduleFrom` to `endDate`, days before `startDate` labelled as pre-event. */
export function eventDays(e: Pick<EventModel, 'scheduleFrom' | 'startDate' | 'endDate' | 'preEventLabel'>) {
  const out: { key: string; label: string; caption: string }[] = [];
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let n = 0;
  for (let t = Date.parse(e.scheduleFrom); t <= Date.parse(e.endDate); t += DAY_MS) {
    const key = new Date(t).toISOString().slice(0, 10);
    const d = new Date(t);
    const before = key < e.startDate;
    if (!before) n++;
    out.push({
      key,
      label: `${d.getUTCDate()} ${month[d.getUTCMonth()]}`,
      caption: before ? (e.preEventLabel ?? 'Before the event') : `Day ${n}`,
    });
  }
  return out;
}
