/**
 * Static fallback content (HD-20, HDP-11 section 5, R-15): what people see when the Help Desk or
 * the whole Supabase project is unreachable. Built from a pack body by the pack builder with every
 * release; read by the app (cached and bundled) and the static page outside Supabase.
 * Public information only.
 */
import type { PackBody } from './pack';

export const FALLBACK_TOP_ANSWERS = 10;

export interface HelpdeskFallback {
  eventId: string;
  eventName: string;
  host: string;
  startDate: string;
  endDate: string;
  websiteUrl: string | null;
  safetyRoute: string | null;
  emergencyGuidance: string | null;
  contacts: { label: string; phone: string | null; email: string | null; hours: string | null }[];
  answers: { question: string; answer: string; asOf: string }[];
  packVersion: number;
  builtAt: string;
}

const pick = (text: Record<string, string | null | undefined> | undefined, lang: string) =>
  text?.[lang]?.trim() || null;

export function buildFallback(body: PackBody, packVersion: number, now: Date = new Date()): HelpdeskFallback {
  const lang = body.event.defaultLanguage;
  const answers = body.answers
    .filter((a) => a.audience.includes('public'))
    .filter((a) => !a.validUntil || Date.parse(a.validUntil) > now.getTime())
    .map((a) => ({ question: a.questions[lang]?.[0] ?? '', answer: pick(a.answer, lang) ?? '', asOf: a.updatedAt }))
    .filter((a) => a.question && a.answer)
    .slice(0, FALLBACK_TOP_ANSWERS);
  return {
    eventId: body.event.id,
    eventName: body.event.name,
    host: body.event.host,
    startDate: body.event.startDate,
    endDate: body.event.endDate,
    websiteUrl: body.event.websiteUrl,
    safetyRoute: pick(body.contacts.safetyRoute, lang),
    emergencyGuidance: pick(body.contacts.emergencyGuidance, lang),
    contacts: body.contacts.support.map((c) => ({
      label: c.label,
      phone: c.phone ?? null,
      email: c.email ?? null,
      hours: c.hours ?? null,
    })),
    answers,
    packVersion,
    builtAt: now.toISOString(),
  };
}
