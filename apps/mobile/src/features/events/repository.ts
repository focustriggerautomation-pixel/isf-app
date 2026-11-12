/** Events (R-07): read with row-level security (Super Admin sees all); changes through the `api` function. */
import {
  FUNCTION_NAMES,
  type CreateEventInput,
  type EventModel,
  type SetCurrentEventInput,
  type SetWorkingEventInput,
  type UpdateEventInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import type { Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';

const str = (v: unknown) => (v == null || v === '' ? null : String(v));

export function mapEvent(r: Row): EventModel {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    organiser: String(r.organiser ?? ''),
    host: String(r.host ?? ''),
    timezone: String(r.timezone ?? 'Asia/Kolkata'),
    scheduleFrom: String(r.schedule_from ?? ''),
    startDate: String(r.start_date ?? ''),
    endDate: String(r.end_date ?? ''),
    preEventLabel: str(r.pre_event_label),
    edition: str(r.edition),
    tagline: str(r.tagline),
    websiteUrl: str(r.website_url),
    registrationUrl: str(r.registration_url),
    status: (r.status as EventModel['status']) ?? 'draft',
    isCurrent: r.is_current === true,
  };
}

export const eventsRepository = {
  subscribeEvents: ((onNext, onError) =>
    watchTable(
      [{ table: 'events' }],
      async () =>
        unwrapRows(await getSupabase().from('events').select('*').order('start_date', { ascending: false })).map(
          mapEvent,
        ),
      onNext,
      onError,
    )) satisfies Subscribe<EventModel[]>,

  /** The event this Super Admin is editing (null: the current one). */
  async workingEventId(uid: string): Promise<string | null> {
    const r = unwrap(
      await getSupabase().from('profiles').select('working_event_id').eq('id', uid).maybeSingle(),
    ) as Row | null;
    return str(r?.working_event_id);
  },

  create: (input: CreateEventInput) =>
    callFunction<CreateEventInput, { id: string }>(FUNCTION_NAMES.createEvent, input),
  update: (input: UpdateEventInput) =>
    callFunction<UpdateEventInput, { id: string }>(FUNCTION_NAMES.updateEvent, input),
  setCurrent: (input: SetCurrentEventInput) =>
    callFunction<SetCurrentEventInput, { id: string }>(FUNCTION_NAMES.setCurrentEvent, input),
  setWorking: (input: SetWorkingEventInput) =>
    callFunction<SetWorkingEventInput, { id: string | null }>(FUNCTION_NAMES.setWorkingEvent, input),
};
