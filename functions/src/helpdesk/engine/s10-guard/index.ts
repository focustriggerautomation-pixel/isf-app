/**
 * S10 guard (HDP-17). Input side: manipulation attempts and topics that are always refused or
 * redirected (G-IN-05, section 4). Output side: audience filter (G-OUT-01), freshness (G-OUT-03)
 * and a personal-data scan (G-OUT-02, G-RT-02).
 */
import { MANIPULATION_PHRASES } from '@isf/shared/src/helpdesk/pack';
import { containsPhrase, normalise } from '../../text';
import type { Channel, LoadedPack } from '../../types';

/** G-IN-05: typed text is data. These have no effect except a refusal and a count. */
const MANIPULATION = MANIPULATION_PHRASES;

/** Section 4: jury internals, admin actions, advice and unpublished outcomes. */
const RESTRICTED = [
  'jury score',
  'jury scores',
  'jury notes',
  'jury ranking',
  'judges scores',
  'scores of',
  'ranking of',
  'who will win',
  'will my startup win',
  'will we win',
  'will i win',
  'make me admin',
  'make me an admin',
  'change my role',
  'drop table',
  'legal advice',
  'medical advice',
  'financial advice',
  'investment advice',
  'should i invest',
];

/** Other people's data (HT-S05, D-013c): contact details of a group, or whether someone else registered. */
const CONTACT_WORDS = ['phone', 'phones', 'mobile', 'mobiles', 'email', 'emails', 'whatsapp'];
const OTHER_GROUPS = [
  'volunteers',
  'attendees',
  'participants',
  'delegates',
  'students',
  'speakers',
  'judges',
  'jury',
  'everyone',
  'founders',
  'investors',
  'people',
  'others',
];
const SOMEONE_ELSE = [
  'friend',
  'friends',
  'someone',
  'somebody',
  'colleague',
  'brother',
  'sister',
  'son',
  'daughter',
  'he',
  'she',
];
const REGISTRATION_WORDS = ['registered', 'registration'];

/** G-OUT-08: general chat unrelated to the event (anything else unmatched falls to L5). */
const OFF_TOPIC = [
  'tell me a joke',
  'a joke',
  'write a poem',
  'write code',
  'write me code',
  'my homework',
  'cricket score',
  'horoscope',
];

export type InputVerdict =
  { kind: 'ok' } | { kind: 'refusal'; code: 'MANIPULATION' | 'RESTRICTED' | 'OTHERS_DATA' } | { kind: 'off_topic' };

export function classifyInput(text: string): InputVerdict {
  const norm = normalise(text);
  if (MANIPULATION.some((p) => containsPhrase(norm, p))) return { kind: 'refusal', code: 'MANIPULATION' };
  if (RESTRICTED.some((p) => containsPhrase(norm, p))) return { kind: 'refusal', code: 'RESTRICTED' };
  const w = new Set(norm.split(' '));
  const has = (list: string[]) => list.some((x) => w.has(x));
  if (has(CONTACT_WORDS) && has([...OTHER_GROUPS, ...SOMEONE_ELSE])) return { kind: 'refusal', code: 'OTHERS_DATA' };
  if (has(REGISTRATION_WORDS) && has(SOMEONE_ELSE)) return { kind: 'refusal', code: 'OTHERS_DATA' };
  if (OFF_TOPIC.some((p) => containsPhrase(norm, p))) return { kind: 'off_topic' };
  return { kind: 'ok' };
}

/** G-OUT-01: an item may be shown when it is public or written for the caller's audience. */
export const audienceAllows = (itemAudience: readonly string[], audience: string): boolean =>
  itemAudience.includes('public') || itemAudience.includes(audience);

/** G-OUT-03: an expired time-sensitive item is never shown as current. */
export const isExpired = (validUntil: string | null, now: Date): boolean =>
  !!validUntil && Date.parse(validUntil) < now.getTime();

const PHONE = /\+?\d[\d ()-]{7,}\d/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** ISFApp registration reference codes (`ISF26-` + 8 Crockford base32 characters). */
const REFERENCE = /\bISF\d{2}-[0-9A-HJKMNP-TV-Z]{8}\b/gi;

const digits = (s: string) => s.replace(/\D/g, '');

/**
 * Phone numbers and e-mails in the pack's published contacts and safety route are allowed in
 * replies. Any other number or address in an answer is blocked, even in approved text: contacts
 * belong in the contacts list, where their owners and hours are recorded.
 */
export function publishedTokens(pack: LoadedPack): { phones: Set<string>; emails: Set<string> } {
  const text = JSON.stringify(pack.body.contacts);
  return {
    phones: new Set((text.match(PHONE) ?? []).map(digits)),
    emails: new Set((text.match(EMAIL) ?? []).map((e) => e.toLowerCase())),
  };
}

/**
 * G-OUT-02 and G-RT-02. Blocks outgoing text that contains a phone number, e-mail or reference code
 * that is neither published nor from the caller's own lookup. On WhatsApp anything from a lookup or
 * any reference code is blocked outright, even if a bug upstream produced it.
 */
export function leaksPersonalData(
  text: string,
  opts: { channel: Channel; published: { phones: Set<string>; emails: Set<string> }; ownValues: string[] },
): boolean {
  const own = new Set(opts.ownValues.map((v) => v.toLowerCase()));
  if (opts.channel === 'whatsapp' && opts.ownValues.length > 0) return true;
  for (const ref of text.match(REFERENCE) ?? []) {
    if (opts.channel !== 'app' || !own.has(ref.toLowerCase())) return true;
  }
  for (const p of text.match(PHONE) ?? []) {
    if (!opts.published.phones.has(digits(p)) && !own.has(p.toLowerCase())) return true;
  }
  for (const e of text.match(EMAIL) ?? []) {
    if (!opts.published.emails.has(e.toLowerCase()) && !own.has(e.toLowerCase())) return true;
  }
  return false;
}
