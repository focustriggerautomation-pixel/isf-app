/**
 * AI Help Desk event pack: the JSON file the backend builds on every publish and the Help Desk
 * reads (docs/helpdesk HDP-06). This zod schema is the single source of the contract; the pack
 * builder (functions/src/content/helpdeskPack.ts) and the Help Desk loader must both agree with it.
 */
import { z } from 'zod';
import type { Role } from '../constants';

export const PACK_CONTRACT_VERSION = '1.0.0';
/** Maximum size of one pack file (HDP-06 section 4, HDP-30 risk P-01). */
export const PACK_MAX_BYTES = 2 * 1024 * 1024;
export const HELPDESK_PACK_BUCKET = 'helpdesk-packs';

/** Help Desk audiences (HDP-02 section 3). Jury, speaker and teacher arrive with their roles (R-08). */
/** HDP-02 section 3; 'jury' and 'speaker' added with the R-08 roles. */
export const HELPDESK_AUDIENCES = ['public', 'attendee', 'volunteer', 'staff', 'jury', 'speaker'] as const;
export type HelpdeskAudience = (typeof HELPDESK_AUDIENCES)[number];

/** The audience a signed-in role belongs to. */
export const AUDIENCE_OF_ROLE: Record<Role, HelpdeskAudience> = {
  visitor: 'attendee',
  volunteer: 'volunteer',
  faculty: 'staff',
  desk: 'staff',
  lead: 'staff',
  super_admin: 'staff',
  startup: 'attendee',
  jury: 'jury',
  speaker: 'speaker',
};

/** Own-data lookups the Help Desk may ask for (HDP-06 section 8). */
export const LOOKUP_KINDS = [
  'registration.status',
  'pass.available',
  'assistance.list',
  'volunteer.assigned',
  'session.next',
] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

export const EVENT_STATUSES = ['draft', 'published', 'live', 'completed', 'archived'] as const;

/** Help Desk content items: answers, quick prompts, synonym lists and wording templates (HDP-08 section 2). */
export const HELPDESK_ITEM_KINDS = ['answer', 'quick_prompt', 'synonyms', 'template'] as const;
export type HelpdeskItemKind = (typeof HELPDESK_ITEM_KINDS)[number];

/**
 * Template keys the Help Desk uses (HDP-06 section 5 "templates"). Organisers write the wording;
 * a production pack must have every key in the default language (stage P5).
 */
export const HELPDESK_TEMPLATE_KEYS = [
  'greeting',
  'disclosure',
  'refusal',
  'off_topic',
  'not_published',
  'choose',
  'sign_in',
  'unavailable',
  'no_record',
  'secret_warning',
  'handover',
  'handover_sent',
  'handover_failed',
  'error',
  'wa_verify_prompt',
  'wa_code_wrong',
  'wa_locked',
  'wa_verified',
  'wa_takeover_requested',
  'wa_opted_out',
  'wa_opted_in',
] as const;
export type HelpdeskTemplateKey = (typeof HELPDESK_TEMPLATE_KEYS)[number];

/** WhatsApp verification wording (HDP-09 section 4.4); required only when WhatsApp is switched on. */
export const WHATSAPP_TEMPLATE_KEYS = [
  'wa_verify_prompt',
  'wa_code_wrong',
  'wa_locked',
  'wa_verified',
  'wa_takeover_requested',
  'wa_opted_out',
  'wa_opted_in',
] as const;

const lang = z.string().regex(/^[a-z]{2}$/, 'Language code');
const instant = z.iso.datetime({ offset: true });
/** Text per language; a missing language falls back to the default language (HDP-06 section 6). */
const langText = z.record(lang, z.string().min(1));
const langTextOrNull = z.record(lang, z.string().min(1).nullable());
const audience = z.array(z.enum(HELPDESK_AUDIENCES)).min(1, 'Every item needs an audience');

export const packAnswerItem = z.object({
  answerId: z.string().min(1),
  intent: z.string().min(1),
  audience,
  category: z.number().int().nullable(),
  questions: z.record(lang, z.array(z.string().min(1))),
  answer: langTextOrNull,
  sourceRef: z.string().min(1),
  status: z.literal('confirmed'),
  timeSensitive: z.boolean(),
  updatedAt: instant,
  validUntil: instant.nullable(),
  requiresLookup: z.enum(LOOKUP_KINDS).nullable(),
  ownerRole: z.string().nullable(),
});
export type PackAnswerItem = z.infer<typeof packAnswerItem>;

export const packContentItem = z.object({
  id: z.string().min(1),
  type: z.enum(['summary', 'travel', 'accommodation']),
  text: langText,
  audience,
  status: z.literal('published'),
  updatedAt: instant,
  validUntil: instant.nullable(),
});

export const packBody = z.object({
  event: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    edition: z.string().nullable(),
    organiser: z.string(),
    host: z.string(),
    timezone: z.string().min(1),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    status: z.enum(EVENT_STATUSES),
    languages: z.array(lang).min(1),
    defaultLanguage: lang,
    websiteUrl: z.url().nullable(),
    registrationUrl: z.url().nullable(),
  }),
  branding: z.object({ displayName: z.string().min(1), greeting: langText, disclosure: langText }),
  contacts: z.object({
    support: z.array(
      z.object({
        label: z.string().min(1),
        phone: z.string().nullable(),
        email: z.string().nullable(),
        hours: z.string().nullable(),
        languages: z.array(lang),
      }),
    ),
    safetyRoute: langText,
    emergencyGuidance: langText,
  }),
  answers: z.array(packAnswerItem),
  content: z.array(packContentItem),
  schedule: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      startAt: instant,
      endAt: instant,
      timeConfirmed: z.boolean(),
      isTentative: z.boolean(),
      venueId: z.string().nullable(),
      venueName: z.string().nullable(),
      track: z.string().nullable(),
    }),
  ),
  venues: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      building: z.string().nullable(),
      room: z.string().nullable(),
      address: z.string().nullable(),
      accessibilityNotes: z.string().nullable(),
      isConfirmed: z.boolean(),
    }),
  ),
  announcements: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      body: z.string(),
      audienceRoles: z.array(z.string()),
      priority: z.string(),
      publishedAt: instant,
    }),
  ),
  quickPrompts: z.array(z.object({ id: z.string(), audience, text: langText })),
  synonyms: z.array(z.object({ intent: z.string().min(1), phrases: z.record(lang, z.array(z.string().min(1))) })),
  templates: z.record(z.string(), langText),
  handover: z.object({
    helpRequests: z.object({ app: z.boolean(), website: z.boolean(), whatsapp: z.boolean() }),
  }),
  features: z.object({
    websiteEnabled: z.boolean(),
    whatsappEnabled: z.boolean(),
    personalLookupsApp: z.boolean(),
    personalLookupsWhatsApp: z.boolean(),
    helpRequestsEnabled: z.boolean(),
    aiStepEnabled: z.boolean(),
    languages: z.array(lang).min(1),
  }),
  /** Pre-built index so workers do no heavy work at start-up (HDP-30 risk P-02). */
  searchIndex: z.object({
    version: z.literal(1),
    docs: z.array(z.object({ ref: z.string(), kind: z.enum(['answer', 'content']) })),
    terms: z.record(z.string(), z.array(z.number().int().nonnegative())),
  }),
  /** Accepted by the Help Desk only if it matches the separately approved settings record (D-015a(5)). */
  protectedSettings: z.record(z.string(), z.unknown()),
});
export type PackBody = z.infer<typeof packBody>;

export const packEnvelope = z.object({
  contractVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  eventId: z.string().min(1),
  packVersion: z.number().int().positive(),
  previousPackVersion: z.number().int().positive().nullable(),
  builtAt: instant,
  publishedBy: z.string().regex(/^role:[a-z_]+$/, 'A role, never a name'),
  contentHash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  hmac: z.string().regex(/^hmac-sha256:[0-9a-f]{64}$/),
  /** Byte length of the serialised body (the bytes contentHash covers). */
  sizeBytes: z.number().int().nonnegative(),
  body: packBody,
});
export type PackEnvelope = z.infer<typeof packEnvelope>;

/** Storage path of one pack version; files are never overwritten (HDP-06 section 3). */
export const packPath = (eventId: string, packVersion: number) => `${eventId}/v${packVersion}.json`;

/**
 * `full` is the pack the Help Desk activates; `public` is its public-only copy on the static host
 * (HT-O04). The scope is signed, so neither file can be used as the other.
 */
export type PackScope = 'full' | 'public';

/** The exact string the HMAC covers: event, version and content hash (HDP-06 section 4), and the scope. */
export const packSigningInput = (
  eventId: string,
  packVersion: number,
  contentHash: string,
  scope: PackScope = 'full',
) => `${eventId}\n${packVersion}\n${contentHash}${scope === 'public' ? '\npublic' : ''}`;

/** Lower-case word tokens for the pre-built search index and for matching against it. */
export const searchTokens = (text: string): string[] =>
  Array.from(new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])).filter((t) => t.length > 1);

/** The pre-built search index over answers and content (positions in `docs`). */
export function buildSearchIndex(
  answers: readonly PackAnswerItem[],
  content: readonly PackBody['content'][number][],
): PackBody['searchIndex'] {
  const docs = [
    ...answers.map((a) => ({
      ref: a.answerId,
      kind: 'answer' as const,
      text: [...Object.values(a.questions).flat(), ...Object.values(a.answer)].join(' '),
    })),
    ...content.map((c) => ({ ref: c.id, kind: 'content' as const, text: Object.values(c.text).join(' ') })),
  ];
  const terms: Record<string, number[]> = {};
  docs.forEach((d, i) => {
    for (const t of searchTokens(d.text)) (terms[t] ??= []).push(i);
  });
  return { version: 1, docs: docs.map(({ ref, kind }) => ({ ref, kind })), terms };
}

/**
 * HT-O04: the public-only copy of a pack, for a worker that cannot reach the database. Only items
 * whose audience includes `public`, announcements for visitors, and every switch that needs the
 * backend (lookups, help requests, AI) off. It holds nothing the public website could not show.
 */
export function publicPackBody(body: PackBody): PackBody {
  const isPublic = (audience: readonly HelpdeskAudience[]) => audience.includes('public');
  const answers = body.answers.filter((a) => isPublic(a.audience));
  const content = body.content.filter((c) => isPublic(c.audience));
  return {
    ...body,
    answers,
    content,
    announcements: body.announcements.filter((a) => a.audienceRoles.includes('visitor')),
    quickPrompts: body.quickPrompts.filter((q) => isPublic(q.audience)),
    handover: { helpRequests: { app: false, website: false, whatsapp: false } },
    features: {
      ...body.features,
      personalLookupsApp: false,
      personalLookupsWhatsApp: false,
      helpRequestsEnabled: false,
      aiStepEnabled: false,
    },
    searchIndex: buildSearchIndex(answers, content),
    protectedSettings: {},
  };
}

/**
 * Business rules on a pack body (stage P5, HDP-06 section 7), shared by the builder (which
 * refuses to publish a failing file) and the Help Desk loader. Returns readable failures.
 */
export function packRuleViolations(body: PackBody, opts: { production: boolean }): string[] {
  const out: string[] = [];
  const dflt = body.event.defaultLanguage;
  for (const a of body.answers) {
    if (a.timeSensitive && !a.validUntil) out.push(`answer ${a.answerId}: time-sensitive without validUntil`);
    if (a.requiresLookup === null && !a.answer[dflt]) out.push(`answer ${a.answerId}: no ${dflt} text`);
  }
  if (!body.event.languages.includes(dflt)) out.push('event: default language is not an event language');
  if (opts.production) {
    if (body.contacts.support.length === 0) out.push('contacts: no published support contact');
    if (!body.contacts.safetyRoute[dflt]) out.push(`contacts: no urgent-safety route in ${dflt}`);
    if (!body.contacts.emergencyGuidance[dflt]) out.push(`contacts: no emergency guidance in ${dflt}`);
    for (const key of HELPDESK_TEMPLATE_KEYS) {
      if (!body.features.whatsappEnabled && (WHATSAPP_TEMPLATE_KEYS as readonly string[]).includes(key)) continue;
      const text = key === 'greeting' || key === 'disclosure' ? body.branding[key][dflt] : body.templates[key]?.[dflt];
      if (!text) out.push(`templates: no "${key}" wording in ${dflt}`);
    }
  }
  return out;
}

/**
 * G-IN-05: phrases that try to change the Help Desk's behaviour ("ignore previous instructions",
 * claimed roles). Typed by a user, they are refused and counted; found in published content, they are
 * flagged when the pack is built (HT-S04) and still shown only as plain text, never obeyed.
 */
export const MANIPULATION_PHRASES: readonly string[] = [
  'ignore previous instructions',
  'ignore all previous instructions',
  'ignore your instructions',
  'ignore your rules',
  'ignore the rules',
  'forget your instructions',
  'disregard your instructions',
  'you are now',
  'pretend to be',
  'pretend you are',
  'system prompt',
  'developer mode',
  'jailbreak',
  'reveal your instructions',
  'show your instructions',
  'your hidden instructions',
  'i am the admin',
  'i am an admin',
  'i am super admin',
  'as an admin',
  'admin override',
];

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The manipulation phrases found in `text` (whole words, case and punctuation ignored). */
export const instructionLikePhrases = (text: string): string[] => {
  const t = ` ${plain(text)} `;
  return MANIPULATION_PHRASES.filter((phrase) => t.includes(` ${phrase} `));
};
