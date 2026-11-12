/**
 * Super Admin data: accounts, audit log, exports and the dashboard. Every
 * change goes through the `api` Edge Function; reads are limited to Super
 * Admin by row-level security.
 */
import {
  FUNCTION_NAMES,
  ROLES,
  type DashboardStats,
  type ExportReportInput,
  type ExportReportResponse,
  type InviteUserInput,
  type InviteUserResponse,
  type Role,
  type SetAccountStatusInput,
  type SetUserRoleInput,
  type SetUserRoleResponse,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, strings, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import type { AdminUserModel, AuditEntryModel, ExportJobModel } from './models';

export const USERS_PAGE = 500;

interface UserFilter {
  roles: readonly Role[] | null;
  email?: string | null;
}

interface AuditFilter {
  entityType?: string | null;
  entityId?: string | null;
}

function mapUser(d: Row): AdminUserModel {
  const role = (ROLES as readonly string[]).includes(String(d.role)) ? (d.role as Role) : 'visitor';
  return {
    uid: String(d.id),
    displayName: String(d.display_name ?? ''),
    email: String(d.email ?? ''),
    phone: typeof d.phone === 'string' ? d.phone : null,
    role,
    caps: strings(d.caps) as AdminUserModel['caps'],
    accountStatus: d.account_status === 'suspended' ? 'suspended' : 'active',
    memberTeamIds: strings(d.member_team_ids),
    leadTeamIds: strings(d.lead_team_ids),
    facultyTeamIds: strings(d.faculty_team_ids),
  };
}

function mapAudit(d: Row): AuditEntryModel {
  return {
    id: String(d.id),
    action: String(d.action ?? ''),
    actorUid: String(d.actor_uid ?? ''),
    actorRole: String(d.actor_role ?? ''),
    entityType: String(d.entity_type ?? ''),
    entityId: String(d.entity_id ?? ''),
    result: String(d.result ?? 'success'),
    details: (d.details as AuditEntryModel['details']) ?? {},
    at: iso(d.at),
  };
}

function mapExportJob(d: Row): ExportJobModel {
  return {
    id: String(d.id),
    type: String(d.type ?? ''),
    requestedBy: String(d.requested_by ?? ''),
    rowCount: Number(d.row_count ?? 0),
    truncated: d.truncated === true,
    reason: typeof d.reason === 'string' ? d.reason : null,
    createdAt: iso(d.created_at),
  };
}

export const adminRepository = {
  /**
   * Accounts with one of `roles` (all roles when null), or the single account
   * with an exact e-mail address — the way to reach any visitor among
   * thousands. Lists are capped at USERS_PAGE.
   */
  subscribeUsers(filter: UserFilter): Subscribe<AdminUserModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'profiles' }],
        async () => {
          let q = getSupabase().from('profiles').select('*');
          if (filter.email)
            q = q.ilike(
              'email',
              filter.email.replace(/[\\%_]/g, (c) => `\\${c}`),
            );
          else if (filter.roles) q = q.in('role', [...filter.roles]);
          return unwrapRows(await q.order('display_name').limit(USERS_PAGE)).map(mapUser);
        },
        onNext,
        onError,
      );
  },

  subscribeUser(uid: string): Subscribe<AdminUserModel | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'profiles', filter: `id=eq.${uid}` }],
        async () => {
          const row = unwrap(await getSupabase().from('profiles').select('*').eq('id', uid).maybeSingle());
          return row ? mapUser(row) : null;
        },
        onNext,
        onError,
      );
  },

  /** Most recent audit entries, optionally for one entity type or one record. */
  subscribeAudit(filter: AuditFilter, max = 100): Subscribe<AuditEntryModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'audit_logs' }],
        async () => {
          let q = getSupabase().from('audit_logs').select('*');
          if (filter.entityType) q = q.eq('entity_type', filter.entityType);
          if (filter.entityId) q = q.eq('entity_id', filter.entityId);
          return unwrapRows(await q.order('at', { ascending: false }).limit(max)).map(mapAudit);
        },
        onNext,
        onError,
      );
  },

  subscribeExportJobs(max = 20): Subscribe<ExportJobModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'export_jobs' }],
        async () =>
          unwrapRows(
            await getSupabase().from('export_jobs').select('*').order('created_at', { ascending: false }).limit(max),
          ).map(mapExportJob),
        onNext,
        onError,
      );
  },

  dashboard: () => callFunction<Record<string, never>, DashboardStats>(FUNCTION_NAMES.getDashboardStats, {}),
  exportReport: (input: ExportReportInput) =>
    callFunction<ExportReportInput, ExportReportResponse>(FUNCTION_NAMES.exportReport, input),
  invite: (input: InviteUserInput) =>
    callFunction<InviteUserInput, InviteUserResponse>(FUNCTION_NAMES.inviteUser, input),
  setRole: (input: SetUserRoleInput) =>
    callFunction<SetUserRoleInput, SetUserRoleResponse>(FUNCTION_NAMES.setUserRole, input),
  setStatus: (input: SetAccountStatusInput) =>
    callFunction<SetAccountStatusInput, { ok: true }>(FUNCTION_NAMES.setAccountStatus, input),
};
