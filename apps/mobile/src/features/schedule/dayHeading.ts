import { SESSION_KIND_LABELS, type SessionKind } from '@isf/shared';
import type { SessionModel } from './models';

/** Kinds that make a day's name; breaks between sessions do not. */
const NAMING: readonly SessionKind[] = ['ceremony', 'roundtable', 'pitch', 'breakout', 'cultural', 'excursion'];

const list = (words: string[]) =>
  words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} & ${words[words.length - 1]}`;

/**
 * A day's theme for the Schedule header (canvas "a theme for each day"), built only from what is
 * published that day: its most common kinds of session as the title, then how many sessions and
 * where most of them are. Draft days say so. Nothing is invented (owner rule: no unconfirmed facts).
 */
export function dayHeading(sessions: readonly SessionModel[]): { title: string | null; subtitle: string } {
  if (sessions.length === 0) return { title: null, subtitle: 'Nothing published for this day yet' };
  const kinds = new Map<SessionKind, number>();
  for (const x of sessions) if (x.kind && NAMING.includes(x.kind)) kinds.set(x.kind, (kinds.get(x.kind) ?? 0) + 1);
  const top = [...kinds]
    .sort((a, b) => b[1] - a[1] || NAMING.indexOf(a[0]) - NAMING.indexOf(b[0]))
    .slice(0, 3)
    .map(([k]) => SESSION_KIND_LABELS[k]);
  const draft = sessions.some((x) => x.isTentative || !x.timeConfirmed);
  if (draft) return { title: top.length ? list(top) : null, subtitle: 'Draft programme · times to be confirmed' };
  const venues = new Map<string, number>();
  for (const x of sessions) if (x.venueName) venues.set(x.venueName, (venues.get(x.venueName) ?? 0) + 1);
  const [venue, uses] = [...venues].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const count = `${sessions.length} session${sessions.length === 1 ? '' : 's'}`;
  return {
    title: top.length ? list(top) : null,
    subtitle: venue && uses * 2 > sessions.length ? `${count}, most in the ${venue}` : count,
  };
}
