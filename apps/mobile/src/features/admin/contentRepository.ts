/**
 * Content management for Super Admin (§10.5, §15). Drafts, venues, FAQs and
 * event info are written directly (row-level security limits them to Super
 * Admin, CHECK constraints validate every field and pin drafts to status
 * "draft"); publishing and withdrawal go through the `api` Edge Function so
 * they are validated, versioned and audited.
 */
import { randomUUID } from 'expo-crypto';
import {
  FUNCTION_NAMES,
  ROLES,
  type AnnouncementDraftInput,
  type EventInfoInput,
  type FaqInput,
  type PublishResponse,
  type Role,
  type SaveFaqInput,
  type HelpdeskAudience,
  type HelpdeskHealth,
  type HelpdeskIncident,
  type HelpdeskIncidentInput,
  type HelpdeskMode,
  type HelpdeskImportResult,
  type HelpdeskReadiness,
  type HelpdeskItemInput,
  type HelpdeskItemKind,
  type LookupKind,
  type SaveHelpdeskItemInput,
  type SaveVenueInput,
  type SessionDraftInput,
  type SaveSpeakerInput,
  type SetSessionSpeakersInput,
  type SpeakerInput,
  type SpeakerRole,
  type VenueInput,
  type WithdrawAnnouncementInput,
  type WithdrawSessionInput,
  type WithdrawSpeakerInput,
  SPEAKER_ROLES,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, str, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import { audienceOf, kindOf } from '@/features/schedule/sessionMapping';
import type {
  AdminAnnouncementModel,
  AdminFaqModel,
  AdminHelpdeskItemModel,
  AdminSessionModel,
  AdminSpeakerModel,
  AdminVenueModel,
  AnnouncementDraftModel,
  HelpdeskFieldsModel,
  SessionDraftModel,
  SessionSpeakerLinkModel,
} from './models';

const roles = (v: unknown): Role[] =>
  Array.isArray(v) ? v.filter((r): r is Role => (ROLES as readonly string[]).includes(r)) : [];

const mapSession = (d: Row): AdminSessionModel => ({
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
  publicationStatus: d.publication_status === 'withdrawn' ? 'withdrawn' : 'published',
  version: Number(d.version ?? 1),
  kind: kindOf(d.kind),
  audienceCategories: audienceOf(d.audience_categories),
});

const mapSpeaker = (d: Row): AdminSpeakerModel => ({
  id: String(d.id),
  name: String(d.name ?? ''),
  title: str(d.title),
  organisation: str(d.organisation),
  bio: String(d.bio ?? ''),
  userId: str(d.user_id),
  publicationStatus:
    d.publication_status === 'published' || d.publication_status === 'withdrawn' ? d.publication_status : 'draft',
  version: Number(d.version ?? 1),
});

const mapSessionSpeaker = (d: Row): SessionSpeakerLinkModel => ({
  sessionId: String(d.session_id),
  speakerId: String(d.speaker_id),
  role: (SPEAKER_ROLES as readonly string[]).includes(String(d.role)) ? (d.role as SpeakerRole) : 'speaker',
  sortOrder: Number(d.sort_order ?? 0),
});

const mapSessionDraft = (d: Row): SessionDraftModel => ({
  id: String(d.id),
  title: String(d.title ?? ''),
  description: String(d.description ?? ''),
  startAt: iso(d.start_at) ?? new Date(0).toISOString(),
  endAt: iso(d.end_at) ?? new Date(0).toISOString(),
  timeConfirmed: d.time_confirmed === true,
  venueId: str(d.venue_id),
  track: str(d.track),
  isTentative: d.is_tentative !== false,
  updatedAt: iso(d.updated_at),
  kind: kindOf(d.kind),
  audienceCategories: audienceOf(d.audience_categories),
});

const mapAnnouncement = (d: Row): AdminAnnouncementModel => ({
  id: String(d.id),
  title: String(d.title ?? ''),
  body: String(d.body ?? ''),
  audienceRoles: roles(d.audience_roles),
  priority: d.priority === 'important' ? 'important' : 'normal',
  publicationStatus: d.publication_status === 'withdrawn' ? 'withdrawn' : 'published',
  version: Number(d.version ?? 1),
  publishedAt: iso(d.published_at),
});

const mapAnnouncementDraft = (d: Row): AnnouncementDraftModel => ({
  id: String(d.id),
  title: String(d.title ?? ''),
  body: String(d.body ?? ''),
  audienceRoles: roles(d.audience_roles),
  priority: d.priority === 'important' ? 'important' : 'normal',
  updatedAt: iso(d.updated_at),
});

const mapVenue = (d: Row): AdminVenueModel => ({
  id: String(d.id),
  name: String(d.name ?? ''),
  building: str(d.building),
  room: str(d.room),
  address: str(d.address),
  accessibilityNotes: str(d.accessibility_notes),
  isConfirmed: d.is_confirmed === true,
  published: d.published === true,
});

const mapHelpdeskFields = (d: Row): HelpdeskFieldsModel => ({
  audience: Array.isArray(d.audience) ? (d.audience as HelpdeskAudience[]) : ['public'],
  category: d.category == null ? null : Number(d.category),
  questionVariants: Array.isArray(d.question_variants) ? (d.question_variants as string[]) : [],
  timeSensitive: d.time_sensitive === true,
  validUntil: iso(d.valid_until),
  ownerRole: str(d.owner_role),
  sourceRef: str(d.source_ref),
});

const mapFaq = (d: Row): AdminFaqModel => ({
  ...mapHelpdeskFields(d),
  id: String(d.id),
  question: String(d.question ?? ''),
  answer: String(d.answer ?? ''),
  order: Number(d.sort_order ?? 0),
  published: d.published === true,
  status: (d.status as AdminFaqModel['status']) ?? (d.published === true ? 'published' : 'draft'),
});

const mapHelpdeskItem = (d: Row): AdminHelpdeskItemModel => ({
  ...mapHelpdeskFields(d),
  id: String(d.id),
  kind: d.kind as HelpdeskItemKind,
  intent: String(d.intent ?? ''),
  text: str(d.text),
  requiresLookup: (d.requires_lookup as LookupKind | null) ?? null,
  status: (d.status as AdminHelpdeskItemModel['status']) ?? 'draft',
  version: Number(d.version ?? 1),
  updatedAt: iso(d.updated_at) ?? new Date(0).toISOString(),
});

/**
 * Watch a whole table (Super Admin can read drafts and withdrawn items) for the event being edited.
 * Also reloads when the working event (profiles) or the current event (events) changes (R-07).
 */
function all<T>(table: string, map: (d: Row) => T, column: string): Subscribe<T[]> {
  return (onNext, onError) =>
    watchTable(
      [{ table }, { table: 'profiles' }, { table: 'events' }],
      async () => unwrapRows(await getSupabase().from(table).select('*').order(column)).map(map),
      onNext,
      onError,
    );
}

const nullable = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

const DRAFT_TABLES = { sessionDrafts: 'session_drafts', announcementDrafts: 'announcement_drafts' } as const;

const draftRow = (id: string, input: SessionDraftInput, uid: string) => ({
  id,
  title: input.title,
  description: input.description,
  start_at: new Date(input.startAt).toISOString(),
  end_at: new Date(input.endAt).toISOString(),
  time_confirmed: input.timeConfirmed,
  venue_id: input.venueId,
  track: nullable(input.track),
  is_tentative: input.isTentative,
  kind: input.kind,
  audience_categories: input.audienceCategories,
  status: 'draft',
  updated_by: uid,
});

/** IDs for new records are random and URL-safe (they become session / announcement IDs on publish). */
const newRecordId = () => randomUUID();

export const contentRepository = {
  subscribeSessions: all('sessions', mapSession, 'start_at'),
  subscribeSessionDrafts: all('session_drafts', mapSessionDraft, 'start_at'),
  subscribeAnnouncements: all('announcements', mapAnnouncement, 'published_at'),
  subscribeAnnouncementDrafts: all('announcement_drafts', mapAnnouncementDraft, 'updated_at'),
  subscribeVenues: all('venues', mapVenue, 'name'),
  subscribeFaqs: all('faqs', mapFaq, 'sort_order'),
  subscribeHelpdeskItems: all('helpdesk_answers', mapHelpdeskItem, 'intent'),
  subscribeSpeakers: all('speakers', mapSpeaker, 'name'),
  subscribeSessionSpeakers: all('session_speakers', mapSessionSpeaker, 'sort_order'),

  /** A new ID for a brand-new session or announcement draft. */
  newId: (_kind: 'sessionDrafts' | 'announcementDrafts') => newRecordId(),

  async saveSessionDraft(id: string, input: SessionDraftInput, uid: string): Promise<void> {
    unwrap(
      await getSupabase()
        .from('session_drafts')
        .upsert(draftRow(id, input, uid)),
    );
  },

  /** Add a draft only if no draft with this ID exists (ON CONFLICT DO NOTHING); never overwrites an edit. */
  async createSessionDraft(id: string, input: SessionDraftInput, uid: string): Promise<void> {
    unwrap(
      await getSupabase()
        .from('session_drafts')
        .upsert(draftRow(id, input, uid), { onConflict: 'id', ignoreDuplicates: true }),
    );
  },

  /** IDs that exist on the server right now (Super Admin sees all), for the programme import. */
  async existingProgrammeIds(): Promise<{ venues: Set<string>; drafts: Set<string>; sessions: Set<string> }> {
    const ids = async (table: string) =>
      new Set(unwrapRows(await getSupabase().from(table).select('id')).map((r) => String(r.id)));
    const [venues, drafts, sessions] = await Promise.all([ids('venues'), ids('session_drafts'), ids('sessions')]);
    return { venues, drafts, sessions };
  },

  /** Speakers go through the api: Super Admin only, audited. */
  async saveSpeaker(speaker: SpeakerInput): Promise<void> {
    await callFunction<SaveSpeakerInput, PublishResponse>(FUNCTION_NAMES.saveSpeaker, { speaker });
  },

  async withdrawSpeaker(speakerId: string, reason: string): Promise<void> {
    await callFunction<WithdrawSpeakerInput, PublishResponse>(FUNCTION_NAMES.withdrawSpeaker, { speakerId, reason });
  },

  /** Replace a published session's speakers, in order (an empty list clears it). */
  async setSessionSpeakers(sessionId: string, speakers: SetSessionSpeakersInput['speakers']): Promise<void> {
    await callFunction<SetSessionSpeakersInput, { id: string; count: number }>(FUNCTION_NAMES.setSessionSpeakers, {
      sessionId,
      speakers,
    });
  },

  async saveAnnouncementDraft(id: string, input: AnnouncementDraftInput, uid: string): Promise<void> {
    unwrap(
      await getSupabase().from('announcement_drafts').upsert({
        id,
        title: input.title,
        body: input.body,
        audience_roles: input.audienceRoles,
        priority: input.priority,
        status: 'draft',
        updated_by: uid,
      }),
    );
  },

  /** Discard an unpublished working copy (published content is withdrawn instead, never deleted). */
  async discardDraft(kind: 'sessionDrafts' | 'announcementDrafts', id: string): Promise<void> {
    unwrap(await getSupabase().from(DRAFT_TABLES[kind]).delete().eq('id', id));
  },

  /** Through the api: audited, and the AI Help Desk pack (which lists venues) is rebuilt. */
  async saveVenue(id: string, input: VenueInput): Promise<void> {
    await callFunction<SaveVenueInput, PublishResponse>(FUNCTION_NAMES.saveVenue, {
      id,
      venue: {
        ...input,
        building: nullable(input.building),
        room: nullable(input.room),
        address: nullable(input.address),
        accessibilityNotes: nullable(input.accessibilityNotes),
      },
    });
  },

  /** Through the api, so the change is versioned and the AI Help Desk pack is rebuilt. */
  async saveFaq(id: string, input: FaqInput): Promise<void> {
    await callFunction<SaveFaqInput, PublishResponse>(FUNCTION_NAMES.saveFaq, {
      id,
      faq: { ...input, order: Math.round(input.order) },
    });
  },

  newVenueId: () => newRecordId(),
  newFaqId: () => newRecordId(),
  newHelpdeskItemId: () => newRecordId(),

  saveHelpdeskItem: (id: string, item: HelpdeskItemInput) =>
    callFunction<SaveHelpdeskItemInput, PublishResponse>(FUNCTION_NAMES.saveHelpdeskItem, { id, item }),
  withdrawHelpdeskItem: (id: string, reason: string) =>
    callFunction<{ id: string; reason: string }, PublishResponse>(FUNCTION_NAMES.withdrawHelpdeskItem, { id, reason }),
  /** Builds a new AI Help Desk pack from what is published now; fails with the build error code. */
  rebuildHelpdeskPack: (reason: string) =>
    callFunction<{ reason: string }, { packVersion: number; sizeBytes: number }>(FUNCTION_NAMES.rebuildHelpdeskPack, {
      reason,
    }),
  /** Phase 7: the organisers' question list (HDP-14 template) as CSV; saved as drafts only. */
  importHelpdeskAnswers: (csv: string) =>
    callFunction<{ csv: string }, HelpdeskImportResult>(FUNCTION_NAMES.importHelpdeskAnswers, { csv }),
  importGoldenQuestions: (csv: string, replace: boolean) =>
    callFunction<{ csv: string; replace: boolean }, HelpdeskImportResult>(FUNCTION_NAMES.importGoldenQuestions, {
      csv,
      replace,
    }),
  requestHelpdeskScan: () =>
    callFunction<Record<string, never>, { requested: boolean }>(FUNCTION_NAMES.requestHelpdeskScan, {}),
  getHelpdeskHealth: () => callFunction<Record<string, never>, HelpdeskHealth>(FUNCTION_NAMES.getHelpdeskHealth, {}),
  /** Phase 9: switch the running mode (HDP-11 section 4); Super Admin only, reason audited. */
  setHelpdeskMode: (mode: HelpdeskMode, reason: string) =>
    callFunction<{ mode: HelpdeskMode; reason: string }, { eventId: string; mode: HelpdeskMode }>(
      FUNCTION_NAMES.setHelpdeskMode,
      { mode, reason },
    ),
  listHelpdeskIncidents: () =>
    callFunction<{ limit?: number }, { incidents: HelpdeskIncident[] }>(FUNCTION_NAMES.listHelpdeskIncidents, {}),
  saveHelpdeskIncident: (incident: HelpdeskIncidentInput) =>
    callFunction<{ incident: HelpdeskIncidentInput }, HelpdeskIncident>(FUNCTION_NAMES.saveHelpdeskIncident, {
      incident,
    }),
  getHelpdeskReadiness: () =>
    callFunction<Record<string, never>, HelpdeskReadiness>(FUNCTION_NAMES.getHelpdeskReadiness, {}),

  /** Through the api; the backend writes the fixed event facts and rebuilds the AI Help Desk pack. */
  async saveEventInfo(input: EventInfoInput): Promise<void> {
    await callFunction<EventInfoInput, { id: string }>(FUNCTION_NAMES.updateEventInfo, input);
  },

  publishSession: (draftId: string) =>
    callFunction<{ draftId: string }, PublishResponse>(FUNCTION_NAMES.publishSession, { draftId }),
  withdrawSession: (input: WithdrawSessionInput) =>
    callFunction<WithdrawSessionInput, PublishResponse>(FUNCTION_NAMES.withdrawSession, input),
  publishAnnouncement: (draftId: string) =>
    callFunction<{ draftId: string }, PublishResponse>(FUNCTION_NAMES.publishAnnouncement, { draftId }),
  withdrawAnnouncement: (input: WithdrawAnnouncementInput) =>
    callFunction<WithdrawAnnouncementInput, PublishResponse>(FUNCTION_NAMES.withdrawAnnouncement, input),
};
