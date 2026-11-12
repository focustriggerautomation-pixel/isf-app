/**
 * UTC ↔ Asia/Kolkata display helpers (§15.4). Storage is always UTC; every
 * time shown in the app is IST regardless of the device's time zone.
 */
import { useEffect, useState } from 'react';
import { fromIst, toIstParts } from '@isf/shared';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');

type DateInput = Date | number | string;

const toDate = (value: DateInput): Date => (value instanceof Date ? value : new Date(value));

/** `09:30` (24-hour, IST). */
export function formatTime(value: DateInput): string {
  const p = toIstParts(toDate(value));
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** `Fri, 18 Dec` (IST). */
export function formatDate(value: DateInput): string {
  const p = toIstParts(toDate(value));
  return `${DAYS[p.weekday]}, ${p.day} ${MONTHS[p.month - 1]}`;
}

/** `Fri, 18 Dec · 09:30 IST` */
export function formatDateTime(value: DateInput): string {
  return `${formatDate(value)} · ${formatTime(value)} IST`;
}

/** `09:30–11:00` */
export function formatTimeRange(start: DateInput, end: DateInput): string {
  return `${formatTime(start)}–${formatTime(end)}`;
}

/** "Good morning, Asha" by the IST time of day. */
export function greeting(firstName: string, now: DateInput = Date.now()): string {
  const { hour } = toIstParts(toDate(now));
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return firstName ? `${part}, ${firstName}` : part;
}

/** `at 10:42 today (5 min ago)` style freshness text for stale banners. */
export function formatRelativeUpdate(epochMs: number, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - epochMs) / 60_000));
  const ago =
    minutes < 1
      ? 'just now'
      : minutes < 60
        ? `${minutes} min ago`
        : minutes < 1440
          ? `${Math.round(minutes / 60)} h ago`
          : `${Math.round(minutes / 1440)} d ago`;
  return `${formatDate(epochMs)} ${formatTime(epochMs)} (${ago})`;
}

/**
 * Parse an IST wall-clock entry (`YYYY-MM-DD HH:mm`) typed by an organiser
 * into a UTC ISO string. Returns null when invalid. Between the date and the
 * time it accepts a space, `T`, `;`, `#`, `,`, `|`, `@` or `·` (or nothing),
 * since people separate the two in many ways.
 */
export function parseIstInput(text: string): string | null {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})\s*(?:[T;#,|@·]\s*)?(\d{1,2}):(\d{2})\s*$/.exec(text);
  if (!m) return null;
  const [y, mo, d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const date = fromIst(y, mo, d, h, mi);
  const back = toIstParts(date);
  if (back.day !== d || back.month !== mo) return null;
  return date.toISOString();
}

/** Inverse of parseIstInput, for pre-filling forms. */
export function toIstInput(value: DateInput): string {
  const p = toIstParts(toDate(value));
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** Current time that refreshes periodically (keeps "upcoming"/"overdue" views current). */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
