/**
 * S7 schedule (HDP-07 L2, owner decision 24 Nov 2026). When no published answer or article matches,
 * "when / where is X" is answered from the pack's published schedule: every best-matching session
 * with its day, time and venue, in time order. Word matching only, never AI; only what the pack
 * holds (published sessions), so nothing is invented and nothing personal is involved.
 */
import { stem, STOP_WORDS, words } from '../../text';
import type { LoadedPack } from '../../types';

type Session = LoadedPack['body']['schedule'][number];

export type ScheduleResult = { kind: 'hit'; text: string; count: number } | { kind: 'none' };

/** At most this many sessions are listed; the rest are counted. */
export const SCHEDULE_LIST_LIMIT = 8;

/** Words that ask about time or place, not about a topic. */
const QUESTION_WORDS = new Set(
  (
    'time times timing timings start starts starting begin begins end ends finish held happen happens happening ' +
    'venue place location located schedule scheduled programme program agenda timetable session sessions event ' +
    'events day days date today tomorrow tonight morning afternoon evening please tell know about whats wheres ' +
    'whens also any all list show plan planned take taking going there held'
  ).split(' '),
);
/** Asking for the programme itself ("what is the schedule?"). */
const PROGRAMME_WORDS = new Set(
  'schedule programme program agenda timetable happening plan session sessions event events'.split(' '),
);
const MONTH_WORDS = new Set(
  'jan january feb february mar march apr april may jun june jul july aug august sep sept september oct october nov november dec december'.split(
    ' ',
  ),
);
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_WORDS = new Map<string, number>(
  WEEKDAYS.flatMap((d, i) => [[d, i] as const, [d.slice(0, 3), i] as const]),
);

const dayKey = (iso: string | Date, tz: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(iso),
  );
const dayLabel = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(iso))
    .replace(',', '');
const timeLabel = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(new Date(iso))
    .replace(/\s/g, ' ');

/** The event's calendar days, first to last (`YYYY-MM-DD`). */
function eventDays(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  for (let i = 0; d <= last && i < 31; i++) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** The days a question names ("day 2", "18 December", "friday", "today"), and the text without them. */
function daysAsked(text: string, days: string[], now: Date, tz: string): { days: Set<string>; rest: string[] } {
  const asked = new Set<string>();
  let norm = words(text).join(' ');
  norm = norm.replace(/\bday (\d{1,2})\b/g, (_, n: string) => {
    const d = days[Number(n) - 1];
    if (d) asked.add(d);
    return ' ';
  });
  const rest: string[] = [];
  const today = dayKey(now, tz);
  for (const w of norm.split(' ').filter(Boolean)) {
    const num = /^(\d{1,2})(st|nd|rd|th)?$/.exec(w);
    const byDate = num ? days.filter((d) => Number(d.slice(8, 10)) === Number(num[1])) : [];
    if (byDate.length) {
      byDate.forEach((d) => asked.add(d));
      continue;
    }
    const weekday = WEEKDAY_WORDS.get(w);
    if (weekday !== undefined) {
      days.filter((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === weekday).forEach((d) => asked.add(d));
      continue;
    }
    // "Today" outside the event days names no day: the answer then lists every match with its date.
    if (w === 'today' || w === 'tonight') {
      if (days.includes(today)) asked.add(today);
      continue;
    }
    if (w === 'tomorrow') {
      const tomorrow = dayKey(new Date(now.getTime() + 86_400_000), tz);
      if (days.includes(tomorrow)) asked.add(tomorrow);
      continue;
    }
    rest.push(w);
  }
  return { days: asked, rest };
}

const commonPrefix = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};
const ENDINGS = new Set(['s', 'es', 'ing', 'ed', 'er', 'ers', 'al', 'ion', 'ions', 'ation', 'ations']);
/**
 * The same word, the same word with an ending ("pitch" and "pitching"), or two longer words sharing
 * a stem ("inauguration" and "inaugural", "health" and "healthcare"). Never a word inside another
 * one ("break" does not find "breakfast").
 */
const close = (a: string, b: string) => {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.startsWith(short) && ENDINGS.has(long.slice(short.length))) return true;
  return short.length >= 6 && commonPrefix(a, b) >= 5;
};

const sessionWords = new WeakMap<Session, string[]>();
function wordsOf(s: Session): string[] {
  let w = sessionWords.get(s);
  if (!w) {
    w = [...new Set(words(`${s.title} ${s.venueName ?? ''} ${s.description}`).map(stem))];
    sessionWords.set(s, w);
  }
  return w;
}

function line(s: Session, tz: string): string {
  const flags = `${s.timeConfirmed ? '' : ' (time to be confirmed)'}${s.isTentative ? ' (tentative)' : ''}`;
  const venue = s.venueName ? `, ${s.venueName}` : '';
  return `${s.title}: ${dayLabel(s.startAt, tz)}, ${timeLabel(s.startAt, tz)} – ${timeLabel(s.endAt, tz)}${venue}${flags}`;
}

export function searchSchedule(text: string, pack: LoadedPack, now: Date): ScheduleResult {
  const { schedule, event } = pack.body;
  if (schedule.length === 0) return { kind: 'none' };
  const tz = event.timezone;
  const days = eventDays(event.startDate, event.endDate);
  const asked = daysAsked(text, days, now, tz);
  const all = asked.rest.filter((w) => !STOP_WORDS.has(w) && !MONTH_WORDS.has(w));
  const generic = all.some((w) => PROGRAMME_WORDS.has(w));
  const keywords = [...new Set(all.filter((w) => !QUESTION_WORDS.has(w)).map(stem))];

  let pool = [...schedule].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || a.id.localeCompare(b.id));
  if (asked.days.size) pool = pool.filter((s) => asked.days.has(dayKey(s.startAt, tz)));

  let found: Session[];
  if (keywords.length === 0) {
    if (asked.days.size) found = pool;
    else if (generic) {
      const first = dayLabel(pool[0]!.startAt, tz);
      const last = dayLabel(pool[pool.length - 1]!.startAt, tz);
      return {
        kind: 'hit',
        count: 0,
        text: `The programme runs from ${first} to ${last}. Ask about a day (for example "What is on day 2?") or a session (for example "When is lunch?").`,
      };
    } else return { kind: 'none' };
  } else {
    const scored = pool.map((s) => {
      const w = wordsOf(s);
      return { s, score: keywords.filter((k) => w.some((x) => close(k, x))).length / keywords.length };
    });
    const best = Math.max(0, ...scored.map((x) => x.score));
    found = best >= 0.5 ? scored.filter((x) => x.score === best).map((x) => x.s) : [];
  }
  if (found.length === 0) return { kind: 'none' };

  const lines = found.slice(0, SCHEDULE_LIST_LIMIT).map((s) => line(s, tz));
  if (found.length > SCHEDULE_LIST_LIMIT)
    lines.push(`…and ${found.length - SCHEDULE_LIST_LIMIT} more on the Schedule tab.`);
  const only = found.length === 1 ? found[0]!.description.trim() : '';
  if (only) lines.push(only.slice(0, 800));
  return { kind: 'hit', text: lines.join('\n'), count: found.length };
}
