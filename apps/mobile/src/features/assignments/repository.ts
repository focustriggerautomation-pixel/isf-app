/** Visitor ↔ volunteer assignments (§6.3). Reads scoped by RLS; writes via the `api` Edge Function. */
import {
  FUNCTION_NAMES,
  type AssignmentResponse,
  type AssignVolunteerInput,
  type EndAssignmentInput,
  type ReassignVolunteerInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, strings, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrapRows, watchTable } from '@/lib/supabase';
import type { AssignmentModel, StaffOption } from './models';

function mapAssignment(v: Row): AssignmentModel {
  return {
    id: String(v.id),
    registrationId: String(v.registration_id),
    visitorName: String(v.visitor_name ?? 'Visitor'),
    visitorContactPhone: (v.visitor_contact_phone as string | null) ?? null,
    volunteerUserId: String(v.volunteer_user_id),
    volunteerName: String(v.volunteer_name ?? 'Volunteer'),
    volunteerContactPhone: (v.volunteer_contact_phone as string | null) ?? null,
    status: v.status === 'ended' ? 'ended' : 'active',
    assignedAt: iso(v.assigned_at),
  };
}

const active =
  (column: 'visitor_uid' | 'volunteer_user_id', uid: string): Subscribe<AssignmentModel[]> =>
  (onNext, onError) =>
    watchTable(
      [{ table: 'assignments', filter: `${column}=eq.${uid}` }],
      async () =>
        unwrapRows(await getSupabase().from('assignments').select('*').eq(column, uid).eq('status', 'active')).map(
          mapAssignment,
        ),
      onNext,
      onError,
    );

export const assignmentsRepository = {
  /** Visitor: their assigned volunteer (at most one active). */
  subscribeMyVolunteer: (uid: string) => active('visitor_uid', uid),
  /** Volunteer: visitors assigned to them. */
  subscribeMyVisitors: (uid: string) => active('volunteer_user_id', uid),

  subscribeForRegistration(registrationId: string): Subscribe<AssignmentModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'assignments', filter: `registration_id=eq.${registrationId}` }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('assignments')
              .select('*')
              .eq('registration_id', registrationId)
              .order('assigned_at', { ascending: false }),
          ).map(mapAssignment),
        onNext,
        onError,
      );
  },

  /** Active volunteers and leads who can accompany visitors. */
  subscribeHosts(): Subscribe<StaffOption[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'staff_directory' }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('staff_directory')
              .select('user_id, display_name, role, team_ids')
              .eq('listed', true)
              .eq('account_status', 'active')
              .in('role', ['volunteer', 'lead'])
              .order('display_name'),
          ).map((d) => ({
            uid: String(d.user_id),
            displayName: String(d.display_name ?? ''),
            role: String(d.role),
            teamIds: strings(d.team_ids),
          })),
        onNext,
        onError,
      );
  },

  assign: (input: AssignVolunteerInput) =>
    callFunction<AssignVolunteerInput, AssignmentResponse>(FUNCTION_NAMES.assignVolunteer, input),
  reassign: (input: ReassignVolunteerInput) =>
    callFunction<ReassignVolunteerInput, AssignmentResponse>(FUNCTION_NAMES.reassignVolunteer, input),
  end: (input: EndAssignmentInput) =>
    callFunction<EndAssignmentInput, { ok: true }>(FUNCTION_NAMES.endAssignment, input),
};
