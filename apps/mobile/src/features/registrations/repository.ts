/**
 * Registrations (§7, §8). Reads are scoped by row-level security; every change
 * goes through the `api` Edge Function (create, permitted owner edits, link,
 * status).
 */
import {
  FUNCTION_NAMES,
  type ChangeRegistrationStatusInput,
  type ChangeRegistrationStatusResponse,
  type CreateRegistrationInput,
  type CreateRegistrationResponse,
  type ImportCsvInput,
  type ImportResponse,
  type LinkRegistrationInput,
  type LinkRegistrationResponse,
  type RegistrationStatus,
  type UpdateMyRegistrationInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import type { ContactModel, HistoryModel, RegistrationModel } from './models';

function mapRegistration(d: Row): RegistrationModel {
  return {
    id: String(d.id),
    referenceCode: String(d.reference_code ?? ''),
    fullName: String(d.full_name ?? ''),
    organisation: (d.organisation as string | null) ?? null,
    category: (d.category as RegistrationModel['category']) ?? 'other',
    status: (d.status as RegistrationStatus) ?? 'submitted',
    statusReason: (d.status_reason as string | null) ?? null,
    statusUpdatedAt: iso(d.status_updated_at),
    checkInStatus: (d.check_in_status as RegistrationModel['checkInStatus']) ?? 'not_checked_in',
    checkedInAt: iso(d.checked_in_at),
    activeAssignmentId: (d.active_assignment_id as string | null) ?? null,
    activeVolunteerId: (d.active_volunteer_id as string | null) ?? null,
    sourceSystem: (d.source_system as RegistrationModel['sourceSystem']) ?? 'mobile',
    syncStatus: (d.sync_status as RegistrationModel['syncStatus']) ?? 'synced',
    ownerUid: (d.owner_uid as string | null) ?? null,
    version: Number(d.version ?? 1),
    createdAt: iso(d.created_at),
  };
}

function mapContact(d: Row | null): ContactModel | null {
  if (!d) return null;
  const a = (d.arrival ?? {}) as Row;
  return {
    email: (d.email as string | null) ?? null,
    phone: (d.phone as string | null) ?? null,
    arrival: {
      mode: (a.mode as ContactModel['arrival']['mode']) ?? null,
      expectedAt: iso(a.expectedAt),
      pickupRequired: a.pickupRequired === true,
      pickupPoint: (a.pickupPoint as string | null) ?? null,
      notes: (a.notes as string | null) ?? null,
    },
    accessibilityNeeds: (d.accessibility_needs as string | null) ?? null,
    accommodationNotes: (d.accommodation_notes as string | null) ?? null,
  };
}

const db = () => getSupabase();

export const registrationsRepository = {
  /** The signed-in visitor's own registration (null if none yet). */
  subscribeMine(uid: string): Subscribe<RegistrationModel | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registrations', filter: `owner_uid=eq.${uid}` }],
        async () => {
          const row = unwrap(await db().from('registrations').select('*').eq('owner_uid', uid).limit(1).maybeSingle());
          return row ? mapRegistration(row) : null;
        },
        onNext,
        onError,
      );
  },

  subscribeOne(registrationId: string): Subscribe<RegistrationModel | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registrations', filter: `id=eq.${registrationId}` }],
        async () => {
          const row = unwrap(await db().from('registrations').select('*').eq('id', registrationId).maybeSingle());
          return row ? mapRegistration(row) : null;
        },
        onNext,
        onError,
      );
  },

  subscribeContact(registrationId: string): Subscribe<ContactModel | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registration_contacts', filter: `registration_id=eq.${registrationId}` }],
        async () =>
          mapContact(
            unwrap(
              await db().from('registration_contacts').select('*').eq('registration_id', registrationId).maybeSingle(),
            ),
          ),
        onNext,
        onError,
      );
  },

  /** The opaque QR token — readable only by the owner. */
  subscribePassToken(registrationId: string): Subscribe<string | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registration_passes', filter: `registration_id=eq.${registrationId}` }],
        async () => {
          const row = unwrap(
            await db()
              .from('registration_passes')
              .select('token, active')
              .eq('registration_id', registrationId)
              .maybeSingle(),
          );
          return row?.active ? String(row.token) : null;
        },
        onNext,
        onError,
      );
  },

  subscribeHistory(registrationId: string): Subscribe<HistoryModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registration_history', filter: `registration_id=eq.${registrationId}` }],
        async () =>
          unwrapRows(
            await db()
              .from('registration_history')
              .select('*')
              .eq('registration_id', registrationId)
              .order('at', { ascending: false })
              .limit(50),
          ).map((v) => ({
            id: String(v.id),
            from: (v.from_status as RegistrationStatus | null) ?? null,
            to: v.to_status as RegistrationStatus,
            reason: (v.reason as string | null) ?? null,
            actorRole: String(v.actor_role ?? ''),
            at: iso(v.at),
          })),
        onNext,
        onError,
      );
  },

  /** Super Admin / desk list, newest first, optionally filtered by status. */
  subscribeAll(status: RegistrationStatus | null, max = 200): Subscribe<RegistrationModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registrations' }],
        async () => {
          let q = db().from('registrations').select('*');
          if (status) q = q.eq('status', status);
          return unwrapRows(await q.order('created_at', { ascending: false }).limit(max)).map(mapRegistration);
        },
        onNext,
        onError,
      );
  },

  create: (input: CreateRegistrationInput) =>
    callFunction<CreateRegistrationInput, CreateRegistrationResponse>(FUNCTION_NAMES.createRegistration, input),
  updateMine: (input: UpdateMyRegistrationInput) =>
    callFunction<UpdateMyRegistrationInput, { ok: true; status: RegistrationStatus }>(
      FUNCTION_NAMES.updateMyRegistration,
      input,
    ),
  link: (input: LinkRegistrationInput) =>
    callFunction<LinkRegistrationInput, LinkRegistrationResponse>(FUNCTION_NAMES.linkRegistration, input),
  changeStatus: (input: ChangeRegistrationStatusInput) =>
    callFunction<ChangeRegistrationStatusInput, ChangeRegistrationStatusResponse>(
      FUNCTION_NAMES.changeRegistrationStatus,
      input,
    ),
  importCsv: (input: ImportCsvInput) =>
    callFunction<ImportCsvInput, ImportResponse>(FUNCTION_NAMES.importRegistrationsCsv, input),
};
