/**
 * Asia/Kolkata (IST) conversion helpers. IST is a fixed UTC+05:30 offset with
 * no daylight saving, so conversions are exact arithmetic and do not depend on
 * the device's Intl/ICU data. All storage is UTC (§15.4).
 */
import { EVENT_UTC_OFFSET_MINUTES } from './constants';

const OFFSET_MS = EVENT_UTC_OFFSET_MINUTES * 60_000;

interface IstParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday */
  weekday: number;
}

/** Calendar/clock parts of a UTC instant as seen in Asia/Kolkata. */
export function toIstParts(instant: Date | number): IstParts {
  const shifted = new Date((typeof instant === 'number' ? instant : instant.getTime()) + OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

/** UTC instant for a wall-clock time in Asia/Kolkata. */
export function fromIst(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - OFFSET_MS);
}

/** `YYYY-MM-DD` of the instant in Asia/Kolkata. */
export function istDateKey(instant: Date | number): string {
  const p = toIstParts(instant);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Parse `YYYY-MM-DD` (an IST calendar day) into its UTC [start, end) range. */
export function istDayRange(dateKey: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) throw new Error(`Invalid date key: ${dateKey}`);
  const start = fromIst(Number(m[1]), Number(m[2]), Number(m[3]));
  return { start, end: new Date(start.getTime() + 24 * 3_600_000) };
}

/** Whether an instant falls inside an event's days, `from` to `to` inclusive (IST `YYYY-MM-DD`). */
export function isWithinScheduleWindow(instant: Date, from: string, to: string): boolean {
  const start = istDayRange(from).start.getTime();
  const end = istDayRange(to).end.getTime();
  const t = instant.getTime();
  return t >= start && t < end;
}
