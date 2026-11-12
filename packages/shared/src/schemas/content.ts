import { z } from 'zod';
import {
  ANNOUNCEMENT_PRIORITIES,
  EXPORT_TYPES,
  REGISTRATION_CATEGORIES,
  RESTRICTED_EXPORT_TYPES,
  ROLES,
  SESSION_KINDS,
  SPEAKER_ROLES,
} from '../constants';
import { HELPDESK_MODES } from '../helpdesk/modes';
import { HELPDESK_AUDIENCES, HELPDESK_ITEM_KINDS, HELPDESK_TEMPLATE_KEYS, LOOKUP_KINDS } from '../helpdesk/pack';
import { HELPDESK_PLAYBOOKS } from '../helpdesk/incidents';
import { docId, isoInstant, optionalText, reason, requiredText } from './common';

/** Draft form for a schedule session (§15.2). Times are UTC instants. */
export const sessionDraftInput = z
  .object({
    title: requiredText(3, 140, 'Title'),
    description: z.string().trim().max(2000).default(''),
    startAt: isoInstant,
    endAt: isoInstant,
    timeConfirmed: z.boolean().default(false),
    venueId: docId.nullable().default(null),
    track: optionalText(60),
    isTentative: z.boolean().default(true),
    kind: z.enum(SESSION_KINDS).nullable().default(null),
    // Recommended for these registration categories; empty means everyone. Never hides a session.
    audienceCategories: z
      .array(z.enum(REGISTRATION_CATEGORIES))
      .max(REGISTRATION_CATEGORIES.length * 2)
      .default([])
      .transform((list) => [...new Set(list)]),
  })
  .refine((v) => Date.parse(v.endAt) > Date.parse(v.startAt), {
    message: 'End must be after start',
    path: ['endAt'],
  });
export type SessionDraftInput = z.infer<typeof sessionDraftInput>;

export const publishSessionInput = z.object({ draftId: docId });

export const withdrawSessionInput = z.object({ sessionId: docId, reason });
export type WithdrawSessionInput = z.infer<typeof withdrawSessionInput>;

/** A speaker on the programme. No phone number or e-mail is kept. */
export const speakerInput = z.object({
  id: docId,
  name: requiredText(2, 120, 'Name'),
  title: optionalText(120),
  organisation: optionalText(160),
  bio: z.string().trim().max(1500).default(''),
  /** The speaker's own app account, so Schedule can show them their sessions. */
  userId: z.string().uuid().nullable().default(null),
  published: z.boolean().default(false),
});
export type SpeakerInput = z.infer<typeof speakerInput>;

export const saveSpeakerInput = z.object({ speaker: speakerInput });
export type SaveSpeakerInput = z.infer<typeof saveSpeakerInput>;

export const withdrawSpeakerInput = z.object({ speakerId: docId, reason });
export type WithdrawSpeakerInput = z.infer<typeof withdrawSpeakerInput>;

/** Replace a published session's speaker list (an empty list clears it). */
export const setSessionSpeakersInput = z.object({
  sessionId: docId,
  speakers: z
    .array(z.object({ speakerId: docId, role: z.enum(SPEAKER_ROLES), sortOrder: z.number().int().min(0).max(99) }))
    .max(20)
    .refine((list) => new Set(list.map((s) => s.speakerId)).size === list.length, {
      message: 'Each speaker can appear only once in a session',
    }),
});
export type SetSessionSpeakersInput = z.infer<typeof setSessionSpeakersInput>;

export const announcementDraftInput = z.object({
  title: requiredText(3, 120, 'Title'),
  body: requiredText(3, 4000, 'Message'),
  audienceRoles: z.array(z.enum(ROLES)).min(1, 'Choose at least one audience'),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('normal'),
});
export type AnnouncementDraftInput = z.infer<typeof announcementDraftInput>;

export const publishAnnouncementInput = z.object({ draftId: docId });

export const withdrawAnnouncementInput = z.object({ announcementId: docId, reason });
export type WithdrawAnnouncementInput = z.infer<typeof withdrawAnnouncementInput>;

export const venueInput = z.object({
  name: requiredText(2, 120, 'Name'),
  building: optionalText(120),
  room: optionalText(60),
  address: optionalText(300),
  coordinates: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .nullable()
    .default(null),
  accessibilityNotes: optionalText(500),
  isConfirmed: z.boolean().default(false),
  published: z.boolean().default(false),
});
export type VenueInput = z.infer<typeof venueInput>;

/** Create or update a venue through the api (audited; the Help Desk pack is rebuilt). */
export const saveVenueInput = z.object({ id: docId, venue: venueInput });
export type SaveVenueInput = z.infer<typeof saveVenueInput>;

/**
 * Help Desk fields shared by FAQs and Help Desk items (HDP-08 section 2). On an FAQ they are
 * optional: an omitted field keeps its stored value, so older forms do not reset them.
 */
const helpdeskItemFields = {
  audience: z.array(z.enum(HELPDESK_AUDIENCES)).min(1, 'Choose at least one audience'),
  category: z.number().int().min(0).max(99).nullable(),
  questionVariants: z.array(requiredText(2, 200, 'Question')).max(30),
  timeSensitive: z.boolean(),
  validUntil: isoInstant.nullable(),
  ownerRole: optionalText(60),
  sourceRef: optionalText(120),
};

const needsValidUntil = (v: { timeSensitive?: boolean; validUntil?: string | null }) =>
  !v.timeSensitive || !!v.validUntil;
const VALID_UNTIL_MESSAGE = { message: 'Time-sensitive answers need a "valid until" date', path: ['validUntil'] };

export const faqInput = z
  .object({
    question: requiredText(5, 200, 'Question'),
    answer: requiredText(2, 2000, 'Answer'),
    order: z.number().int().min(0).max(1000).default(0),
    published: z.boolean().default(false),
    audience: helpdeskItemFields.audience.optional(),
    category: helpdeskItemFields.category.optional(),
    questionVariants: helpdeskItemFields.questionVariants.optional(),
    timeSensitive: helpdeskItemFields.timeSensitive.optional(),
    validUntil: helpdeskItemFields.validUntil.optional(),
    ownerRole: helpdeskItemFields.ownerRole,
    sourceRef: helpdeskItemFields.sourceRef,
  })
  .refine(needsValidUntil, VALID_UNTIL_MESSAGE);
export type FaqInput = z.infer<typeof faqInput>;

/** Create or update an FAQ through the api (history kept, Help Desk pack rebuilt). */
export const saveFaqInput = z.object({ id: docId, faq: faqInput });
export type SaveFaqInput = z.infer<typeof saveFaqInput>;

/**
 * A Help Desk item: a predefined answer (optionally filled from an own-data lookup), a quick
 * prompt, a synonym list (`questionVariants` are the phrases) or a wording template (`intent`
 * is the template key). English only for launch (OS-31).
 */
export const helpdeskItemInput = z
  .object({
    kind: z.enum(HELPDESK_ITEM_KINDS),
    intent: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9_.-]+$/, 'Use lower-case letters, digits, dots, dashes and underscores'),
    text: optionalText(2000),
    requiresLookup: z.enum(LOOKUP_KINDS).nullable().default(null),
    published: z.boolean().default(false),
    audience: helpdeskItemFields.audience.default(['public']),
    category: helpdeskItemFields.category.default(null),
    questionVariants: helpdeskItemFields.questionVariants.default([]),
    timeSensitive: helpdeskItemFields.timeSensitive.default(false),
    validUntil: helpdeskItemFields.validUntil.default(null),
    ownerRole: helpdeskItemFields.ownerRole,
    sourceRef: helpdeskItemFields.sourceRef,
  })
  .refine(needsValidUntil, VALID_UNTIL_MESSAGE)
  .refine((v) => v.kind !== 'template' || (HELPDESK_TEMPLATE_KEYS as readonly string[]).includes(v.intent), {
    message: 'Unknown template key',
    path: ['intent'],
  })
  .refine((v) => !!v.text || (v.kind === 'synonyms' && v.questionVariants.length > 0), {
    message: 'Write the text',
    path: ['text'],
  })
  .refine((v) => v.kind === 'answer' || v.requiresLookup === null, {
    message: 'Only answers can use a lookup',
    path: ['requiresLookup'],
  });
export type HelpdeskItemInput = z.infer<typeof helpdeskItemInput>;

export const saveHelpdeskItemInput = z.object({ id: docId, item: helpdeskItemInput });
export type SaveHelpdeskItemInput = z.infer<typeof saveHelpdeskItemInput>;

export const withdrawHelpdeskItemInput = z.object({ id: docId, reason });

/** Super Admin "rebuild": produce a new pack from what is published now. */
export const rebuildHelpdeskPackInput = z.object({ reason });

const helpdeskCsv = z
  .string()
  .min(1, 'The file is empty')
  .max(2_000_000, 'CSV is larger than 2 MB; split it into several files');

/** Phase 7: the organisers' question list (HDP-14 section 2) as CSV. Creates drafts only (HDP-13). */
export const importHelpdeskAnswersInput = z.object({ csv: helpdeskCsv });

/** Phase 7: golden questions (HDP-22 section 2) as CSV; `replace` removes the event's others first. */
export const importGoldenQuestionsInput = z.object({ csv: helpdeskCsv, replace: z.boolean().default(false) });

/** Asks the Help Desk to run the scan (HDP-21 section 6), which also runs the golden set. */
export const requestHelpdeskScanInput = z.object({});

export const getHelpdeskHealthInput = z.object({});

/** Switch the Help Desk's running mode (HDP-11 section 4); the reason is kept with the audit row. */
export const setHelpdeskModeInput = z.object({ mode: z.enum(HELPDESK_MODES), reason: reason });

/** One incident in the event-day log (HDP-23). `id` updates an existing one. */
export const helpdeskIncidentInput = z
  .object({
    id: z.uuid().optional(),
    playbook: z.enum(HELPDESK_PLAYBOOKS),
    severity: z.enum(['minor', 'major', 'critical']),
    status: z.enum(['open', 'resolved', 'reviewed']),
    summary: requiredText(3, 200, 'Summary'),
    detail: z.string().trim().max(5000).default(''),
    traceId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._-]{8,64}$/, 'A trace ID is 8 to 64 letters, digits, dots, dashes or underscores')
      .nullable()
      .default(null),
    packVersion: z.number().int().positive().nullable().default(null),
    modeUsed: z.enum(HELPDESK_MODES).nullable().default(null),
    review: z.string().trim().max(5000).nullable().default(null),
  })
  .refine((v) => v.status !== 'reviewed' || !!v.review, {
    message: 'A reviewed incident needs the blameless review (HDP-23 section 4)',
    path: ['review'],
  });

export type HelpdeskIncidentInput = z.infer<typeof helpdeskIncidentInput>;

export const listHelpdeskIncidentsInput = z.object({ limit: z.number().int().min(1).max(200).default(50) });

/** Phase 10: the after-event review and the retention register; read-only. */
export const getEventReviewInput = z.object({ top: z.number().int().min(1).max(100).default(20) });

export const getHelpdeskReadinessInput = z.object({});

export const exportReportInput = z
  .object({ type: z.enum(EXPORT_TYPES), reason: reason.optional() })
  .refine((v) => !RESTRICTED_EXPORT_TYPES.includes(v.type) || !!v.reason, {
    message: 'Give a reason for this restricted export',
    path: ['reason'],
  });
export type ExportReportInput = z.infer<typeof exportReportInput>;

export const getDashboardStatsInput = z.object({});

/** Event information editable by Super Admin (§10.5). Dates are fixed by the spec. */
export const eventInfoInput = z.object({
  summary: z.string().trim().max(4000).default(''),
  travelInfo: optionalText(4000),
  accommodationInfo: optionalText(4000),
  helpdeskContacts: z
    .array(
      z.object({
        label: requiredText(2, 80, 'Label'),
        phone: optionalText(20),
        email: optionalText(120),
        /** Contact hours as published, e.g. "9:00–18:00 IST" (R-03). */
        hours: optionalText(120),
        languages: z
          .array(z.string().regex(/^[a-z]{2}$/))
          .max(10)
          .optional(),
      }),
    )
    .max(20)
    .default([]),
  /** Urgent-safety route and emergency guidance (R-03); a production Help Desk pack needs both. */
  safetyRoute: optionalText(1000),
  emergencyGuidance: optionalText(2000),
});
export type EventInfoInput = z.infer<typeof eventInfoInput>;
