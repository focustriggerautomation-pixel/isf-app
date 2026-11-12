/**
 * Public event content (§10.5, §15). Only published sessions, venues and FAQs
 * are queried; row-level security never returns drafts or withdrawn items to
 * non-admins anyway.
 */
import type { Subscribe } from '@/lib/offline';
import { str, type Row } from '@/lib/rows';
import { getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import type { EventInfoModel, FaqModel, SessionModel, VenueModel } from './models';
import { mapSession } from './sessionMapping';

/**
 * Sessions with their speakers embedded. RLS hides unpublished speakers from everyone but Super Admin;
 * the `published` filter on the embed hides them from Super Admin too (the link then has `speakers: null`,
 * which mapSession drops), so the attendee Schedule is the same for every role.
 */
const SESSION_SELECT = '*, session_speakers(role, sort_order, speakers(id, name, title, organisation, user_id))';

function mapVenue(d: Row): VenueModel {
  const c = d.coordinates as { lat?: unknown; lng?: unknown } | null;
  return {
    id: String(d.id),
    name: String(d.name ?? ''),
    building: str(d.building),
    room: str(d.room),
    address: str(d.address),
    coordinates: c && typeof c.lat === 'number' && typeof c.lng === 'number' ? { lat: c.lat, lng: c.lng } : null,
    accessibilityNotes: str(d.accessibility_notes),
    isConfirmed: d.is_confirmed === true,
  };
}

function mapFaq(d: Row): FaqModel {
  return {
    id: String(d.id),
    question: String(d.question ?? ''),
    answer: String(d.answer ?? ''),
    order: Number(d.sort_order ?? 0),
  };
}

/** Shown until the current event's information has loaded (events live in the database, R-07). */
const DEFAULT_EVENT_INFO: EventInfoModel = {
  id: null,
  name: 'ISF event',
  organiser: 'International Startup Foundation (ISF)',
  host: '',
  startDate: '',
  endDate: '',
  welcomeDinnerDate: '',
  preEventLabel: null,
  edition: null,
  tagline: null,
  summary: 'Event details are being finalised. Verified information will be published here.',
  travelInfo: null,
  accommodationInfo: null,
  helpdeskContacts: [],
  safetyRoute: null,
  emergencyGuidance: null,
};

function mapEventInfo(d: Row | null): EventInfoModel {
  if (!d) return DEFAULT_EVENT_INFO;
  return {
    ...DEFAULT_EVENT_INFO,
    id: String(d.id),
    startDate: String(d.start_date ?? ''),
    endDate: String(d.end_date ?? ''),
    welcomeDinnerDate: String(d.welcome_dinner_date ?? d.start_date ?? ''),
    preEventLabel: str(d.pre_event_label),
    edition: str(d.edition),
    tagline: str(d.tagline),
    name: String(d.name ?? DEFAULT_EVENT_INFO.name),
    organiser: String(d.organiser ?? DEFAULT_EVENT_INFO.organiser),
    host: String(d.host ?? DEFAULT_EVENT_INFO.host),
    summary: String(d.summary ?? DEFAULT_EVENT_INFO.summary),
    travelInfo: str(d.travel_info),
    accommodationInfo: str(d.accommodation_info),
    helpdeskContacts: Array.isArray(d.helpdesk_contacts)
      ? (d.helpdesk_contacts as Row[]).map((c) => ({
          label: String(c.label ?? 'Helpdesk'),
          phone: str(c.phone),
          email: str(c.email),
          hours: str(c.hours),
        }))
      : [],
    safetyRoute: str((d.safety_route as Row | null)?.en),
    emergencyGuidance: str((d.emergency_guidance as Row | null)?.en),
  };
}

export const scheduleRepository = {
  subscribeSessions: ((onNext, onError) =>
    watchTable(
      [{ table: 'sessions' }, { table: 'events' }, { table: 'speakers' }, { table: 'session_speakers' }],
      async () => {
        const supabase = getSupabase();
        const me = (await supabase.auth.getSession()).data.session?.user.id ?? null;
        return unwrapRows(
          await supabase
            .from('sessions')
            .select(SESSION_SELECT)
            .eq('publication_status', 'published')
            .eq('session_speakers.speakers.publication_status', 'published')
            .order('start_at', { ascending: true }),
        ).map((d) => mapSession(d, me));
      },
      onNext,
      onError,
    )) satisfies Subscribe<SessionModel[]>,

  subscribeVenues: ((onNext, onError) =>
    watchTable(
      [{ table: 'venues' }, { table: 'events' }],
      async () =>
        unwrapRows(await getSupabase().from('venues').select('*').eq('published', true).order('name')).map(mapVenue),
      onNext,
      onError,
    )) satisfies Subscribe<VenueModel[]>,

  subscribeFaqs: ((onNext, onError) =>
    watchTable(
      [{ table: 'faqs' }, { table: 'events' }],
      async () =>
        unwrapRows(await getSupabase().from('faqs').select('*').eq('published', true).order('sort_order')).map(mapFaq),
      onNext,
      onError,
    )) satisfies Subscribe<FaqModel[]>,

  subscribeEventInfo: ((onNext, onError) =>
    watchTable(
      // The current event can change (events), and Super Admin can switch the event they edit (profiles).
      [{ table: 'event_info' }, { table: 'events' }, { table: 'profiles' }],
      async () =>
        mapEventInfo(
          // Row-level security returns only the event the caller sees (the current one; Super Admin's working one).
          unwrap(await getSupabase().from('event_info').select('*').maybeSingle()),
        ),
      onNext,
      onError,
    )) satisfies Subscribe<EventInfoModel>,
};
