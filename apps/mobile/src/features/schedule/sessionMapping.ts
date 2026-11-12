/** Session rows (with their embedded speaker links) to app models. Pure, so it is tested on its own. */
import {
  REGISTRATION_CATEGORIES,
  SESSION_KINDS,
  SPEAKER_ROLES,
  type RegistrationCategory,
  type SessionKind,
  type SpeakerRole,
} from '@isf/shared';
import { iso, str, type Row } from '@/lib/rows';
import type { SessionModel, SessionSpeakerModel } from './models';

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null;

/** A known session kind, or null (unknown values from a newer database are ignored). */
export const kindOf = (v: unknown): SessionKind | null => oneOf<SessionKind>(SESSION_KINDS, v);

/** Known registration categories only. */
export const audienceOf = (v: unknown): RegistrationCategory[] =>
  Array.isArray(v)
    ? v.filter((c): c is RegistrationCategory => (REGISTRATION_CATEGORIES as readonly string[]).includes(String(c)))
    : [];

function mapSpeakers(links: unknown, me: string | null): SessionSpeakerModel[] {
  if (!Array.isArray(links)) return [];
  return (links as Row[])
    .filter((l) => l.speakers && typeof l.speakers === 'object')
    .map((l) => ({ link: l, person: l.speakers as Row }))
    .sort((a, b) => Number(a.link.sort_order ?? 0) - Number(b.link.sort_order ?? 0))
    .map(({ link, person }) => ({
      id: String(person.id),
      name: String(person.name ?? ''),
      title: str(person.title),
      organisation: str(person.organisation),
      role: oneOf<SpeakerRole>(SPEAKER_ROLES, link.role) ?? 'speaker',
      isMe: me !== null && person.user_id === me,
    }));
}

/** `me` is the signed-in user's id (or null), to mark their own sessions. */
export function mapSession(d: Row, me: string | null): SessionModel {
  return {
    id: String(d.id),
    title: String(d.title ?? ''),
    description: String(d.description ?? ''),
    startAt: iso(d.start_at) ?? new Date(0).toISOString(),
    endAt: iso(d.end_at) ?? new Date(0).toISOString(),
    timeConfirmed: d.time_confirmed === true,
    venueId: str(d.venue_id),
    venueName: str(d.venue_name),
    track: str(d.track),
    isTentative: d.is_tentative !== false,
    version: typeof d.version === 'number' ? d.version : 1,
    updatedAt: iso(d.updated_at),
    kind: kindOf(d.kind),
    audienceCategories: audienceOf(d.audience_categories),
    speakers: mapSpeakers(d.session_speakers, me),
  };
}
