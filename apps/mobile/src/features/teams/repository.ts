/** Teams and the staff directory (§9.2, §10.3). Configuration changes go through the `api` Edge Function. */
import {
  FUNCTION_NAMES,
  type ImportTeamsCsvInput,
  type SetTeamMembershipInput,
  type TeamImportResult,
  type UpdateTeamInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { strings, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import type { StaffMemberModel, TeamModel } from './models';

function mapTeam(d: Row): TeamModel {
  return {
    id: String(d.id),
    name: String(d.name ?? d.id),
    description: String(d.description ?? ''),
    status: d.status === 'inactive' ? 'inactive' : 'active',
    leadUserIds: strings(d.lead_user_ids),
    facultyCoordinatorIds: strings(d.faculty_coordinator_ids),
    memberUserIds: strings(d.member_user_ids),
    leadsCanApproveTasks: d.leads_can_approve_tasks === true,
  };
}

function mapStaff(d: Row): StaffMemberModel {
  return {
    uid: String(d.user_id),
    displayName: String(d.display_name ?? ''),
    role: String(d.role ?? ''),
    teamIds: strings(d.team_ids),
    contactPhone: (d.contact_phone as string | null) ?? null,
    accountStatus: String(d.account_status ?? 'active'),
  };
}

const teams = (ids: readonly string[] | null): Subscribe<TeamModel[]> => {
  return (onNext, onError) => {
    if (ids && ids.length === 0) {
      onNext({ data: [], fromCache: false });
      return () => {};
    }
    return watchTable(
      [{ table: 'teams' }],
      async () => {
        const q = getSupabase().from('teams').select('*');
        return unwrapRows(await (ids ? q.in('id', [...ids]) : q).order('name')).map(mapTeam);
      },
      onNext,
      onError,
    );
  };
};

const staff = (column: 'team_ids' | 'role', value: string): Subscribe<StaffMemberModel[]> => {
  return (onNext, onError) =>
    watchTable(
      [{ table: 'staff_directory', ...(column === 'role' ? { filter: `role=eq.${value}` } : {}) }],
      async () => {
        const q = getSupabase().from('staff_directory').select('*').eq('listed', true);
        const filtered = column === 'role' ? q.eq('role', value) : q.contains('team_ids', [value]);
        return unwrapRows(await filtered.order('display_name')).map(mapStaff);
      },
      onNext,
      onError,
    );
};

export const teamsRepository = {
  /** Teams by ID (RLS returns only the ones the caller belongs to or supervises). */
  subscribeTeams: (teamIds: readonly string[]) => teams(teamIds),
  subscribeAllTeams: () => teams(null),

  subscribeTeam(teamId: string): Subscribe<TeamModel | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'teams', filter: `id=eq.${teamId}` }],
        async () => {
          const row = unwrap(await getSupabase().from('teams').select('*').eq('id', teamId).maybeSingle());
          return row ? mapTeam(row) : null;
        },
        onNext,
        onError,
      );
  },

  /** Listed staff in a team (members and leads). */
  subscribeMembers: (teamId: string) => staff('team_ids', teamId),
  /** Listed staff with a given role (e.g. faculty coordinators). */
  subscribeByRole: (role: string) => staff('role', role),

  update: (input: UpdateTeamInput) => callFunction<UpdateTeamInput, { ok: true }>(FUNCTION_NAMES.updateTeam, input),
  setMembership: (input: SetTeamMembershipInput) =>
    callFunction<SetTeamMembershipInput, { ok: true; changed: boolean }>(FUNCTION_NAMES.setTeamMembership, input),
  /** Super Admin: create the teams and place people from a CSV (team, email, name, position). */
  importCsv: (csv: string) =>
    callFunction<ImportTeamsCsvInput, TeamImportResult>(FUNCTION_NAMES.importTeamsCsv, { csv }),
};
