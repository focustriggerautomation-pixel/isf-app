/**
 * S4 safety (HDP-07 L0, HD-13, G-IN-03). Fixed English phrase lists plus any organiser-approved
 * phrases published as synonym lists with the intent `safety.urgent`. A match shows the published
 * urgent-safety route and emergency guidance first; when unsure, it is shown anyway (D-015f).
 * No AI is ever used here (D-016b(6)).
 */
import { containsPhrase, normalise } from '../../text';
import type { Contact, LoadedPack } from '../../types';

/** Words and phrases that always show the safety route. Kept broad on purpose. */
const URGENT_PHRASES = [
  'fire',
  'smoke',
  'burning',
  'injured',
  'injury',
  'hurt',
  'bleeding',
  'blood',
  'unconscious',
  'fainted',
  'fainting',
  'collapsed',
  'cant breathe',
  'cannot breathe',
  'not breathing',
  'chest pain',
  'heart attack',
  'seizure',
  'choking',
  'allergic reaction',
  'ambulance',
  'emergency',
  'accident',
  'harass',
  'harassed',
  'harassing',
  'harassment',
  'assault',
  'assaulted',
  'attacked',
  'abuse',
  'abused',
  'stalking',
  'following me',
  'threatened',
  'threatening',
  'unsafe',
  'in danger',
  'police',
  'missing child',
  'lost child',
  'stampede',
  'panic',
  'help me',
  'sos',
];

export const SAFETY_INTENT = 'safety.urgent';

export interface SafetyResult {
  matched: boolean;
  code: 'SAFETY_ROUTE_SHOWN' | 'SAFETY_ROUTE_MISSING' | 'PASS';
  block: { route: string | null; guidance: string | null; contacts: Contact[] } | null;
}

export function publishedContacts(pack: LoadedPack | null): Contact[] {
  return (pack?.body.contacts.support ?? []).map((c) => ({
    label: c.label,
    phone: c.phone,
    email: c.email,
    hours: c.hours,
  }));
}

export function checkSafety(text: string, pack: LoadedPack | null): SafetyResult {
  const norm = normalise(text);
  const lang = pack?.body.event.defaultLanguage ?? 'en';
  const extra = (pack?.body.synonyms ?? [])
    .filter((s) => s.intent === SAFETY_INTENT)
    .flatMap((s) => s.phrases[lang] ?? [])
    .map(normalise);
  const matched = [...URGENT_PHRASES, ...extra].some((p) => containsPhrase(norm, p));
  if (!matched) return { matched: false, code: 'PASS', block: null };
  const route = pack?.body.contacts.safetyRoute[lang] ?? null;
  const guidance = pack?.body.contacts.emergencyGuidance[lang] ?? null;
  return {
    matched: true,
    // A missing route is critical (HDP-21); contacts are still shown.
    code: route ? 'SAFETY_ROUTE_SHOWN' : 'SAFETY_ROUTE_MISSING',
    block: { route, guidance, contacts: publishedContacts(pack) },
  };
}
