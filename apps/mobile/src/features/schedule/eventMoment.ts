import { istDateKey, toIstParts } from '@isf/shared';
import type { SessionModel } from './models';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 86_400_000;

export interface EventMoment {
  phase: 'before' | 'during' | 'after' | 'unknown';
  /** Whole days until the first day (before the event). */
  daysToGo: number | null;
  /** Day number during the event, from 1. */
  day: number | null;
  totalDays: number | null;
  /** Gold capitals above the hero title, or null when the dates are not known yet. */
  eyebrow: string | null;
}

/** `YYYY-MM-DD` → day number, month index. */
const parts = (key: string) => ({ day: Number(key.slice(8, 10)), month: Number(key.slice(5, 7)) - 1 });
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** "17 to 20 December", or "30 November to 2 December" across months. */
function range(start: string, end: string): string {
  const s = parts(start);
  const e = parts(end);
  return s.month === e.month
    ? `${s.day} to ${e.day} ${MONTHS[e.month]}`
    : `${s.day} ${MONTHS[s.month]} to ${e.day} ${MONTHS[e.month]}`;
}

/**
 * Where today (IST) sits in the event, for the hero eyebrow (canvas: "9 days to go · 17 to 20
 * December", "Day 2 of 4 · Friday 18 December"). Dates come from the current event (R-07).
 */
export function eventMoment(
  info: { name: string; startDate: string; endDate: string },
  nowMs: number = Date.now(),
): EventMoment {
  if (!info.startDate || !info.endDate)
    return { phase: 'unknown', daysToGo: null, day: null, totalDays: null, eyebrow: null };
  const today = istDateKey(nowMs);
  const totalDays = dayDiff(info.startDate, info.endDate) + 1;
  const toStart = dayDiff(today, info.startDate);
  if (toStart > 0) {
    const lead = toStart === 1 ? 'Tomorrow' : `${toStart} days to go`;
    return {
      phase: 'before',
      daysToGo: toStart,
      day: null,
      totalDays,
      eyebrow: `${lead} · ${range(info.startDate, info.endDate)}`,
    };
  }
  const day = -toStart + 1;
  if (day > totalDays) return { phase: 'after', daysToGo: null, day: null, totalDays, eyebrow: info.name };
  const p = toIstParts(nowMs);
  return {
    phase: 'during',
    daysToGo: 0,
    day,
    totalDays,
    eyebrow: `Day ${day} of ${totalDays} · ${WEEKDAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]}`,
  };
}

/** "Thursday 17 December at 09:02" (IST). */
export function longDateTime(iso: string): string {
  const p = toIstParts(new Date(iso));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${WEEKDAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]} at ${pad(p.hour)}:${pad(p.minute)}`;
}

/** "2 November" (IST). */
export function dayMonth(iso: string): string {
  const p = toIstParts(new Date(iso));
  return `${p.day} ${MONTHS[p.month - 1]}`;
}

export interface UpcomingSession {
  session: SessionModel;
  /** On now; later today after 17:00 ("tonight"); later today; or another day. */
  when: 'now' | 'tonight' | 'today' | 'later';
}

/** The session on now, else the next one to start (canvas "Tonight" card). */
export function nextSession(sessions: readonly SessionModel[], nowMs: number = Date.now()): UpcomingSession | null {
  const sorted = [...sessions].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const live = sorted.find((s) => Date.parse(s.startAt) <= nowMs && Date.parse(s.endAt) > nowMs);
  if (live) return { session: live, when: 'now' };
  const next = sorted.find((s) => Date.parse(s.startAt) > nowMs);
  if (!next) return null;
  const sameDay = istDateKey(Date.parse(next.startAt)) === istDateKey(nowMs);
  if (!sameDay) return { session: next, when: 'later' };
  return { session: next, when: toIstParts(new Date(next.startAt)).hour >= 17 ? 'tonight' : 'today' };
}
