import {
  FUNCTION_NAMES,
  getDashboardStatsInput,
  isSuperAdmin,
  OPEN_TASK_STATUSES,
  OVERDUE_TASK_STATUSES,
  TEAMS,
  UNRESOLVED_ASSISTANCE_STATUSES,
  type DashboardStats,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { permissionDenied } from '../core/errors';

type Counts = Record<string, number>;

/**
 * Event overview for Super Admin (§10.1). Every figure is a server-side count;
 * the definitions are in DASHBOARD_DEFINITIONS (shared) and are shown next to
 * the figures in the app.
 */
export async function computeDashboardStats(now: Date = new Date()): Promise<DashboardStats> {
  const at = now.toISOString();
  const open = [...OPEN_TASK_STATUSES];
  const overdue = [...OVERDUE_TASK_STATUSES];
  const unresolved = [...UNRESOLVED_ASSISTANCE_STATUSES];
  const totals = (await one<Counts>(
    db(),
    `select
       (select count(*) from public.registrations where status <> 'draft')::int as total,
       (select count(*) from public.registrations where status = 'approved')::int as approved,
       (select count(*) from public.registrations where status in ('submitted', 'under_review'))::int as pending,
       (select count(*) from public.registrations where check_in_status = 'checked_in')::int as checked_in,
       (select count(*) from public.profiles where role = 'volunteer' and account_status = 'active')::int as volunteers,
       (select count(*) from public.tasks where status = any($1::text[]))::int as open,
       (select count(*) from public.tasks where status = 'completed')::int as completed,
       (select count(*) from public.tasks where status = any($2::text[]) and due_at < $3::timestamptz)::int as overdue,
       (select count(*) from public.tasks where status = 'blocked')::int as blocked,
       (select count(*) from public.tasks where status = 'submitted')::int as review,
       (select count(*) from public.assistance_requests where status = any($4::text[]))::int as unresolved,
       (select count(*) from public.assistance_requests where status = 'escalated')::int as escalated`,
    [open, overdue, at, unresolved],
  ))!;

  const perTeam = await db().query<{
    id: string;
    name: string;
    status: string;
    members: number;
    open: number;
    blocked: number;
    overdue: number;
    completed: number;
    staffing: number;
  }>(
    `select tm.id, tm.name, tm.status,
       cardinality(array(select distinct unnest(tm.member_user_ids || tm.lead_user_ids)))::int as members,
       (select count(*) from public.tasks t where t.team_id = tm.id and t.status = any($1::text[]))::int as open,
       (select count(*) from public.tasks t where t.team_id = tm.id and t.status = 'blocked')::int as blocked,
       (select count(*) from public.tasks t where t.team_id = tm.id and t.status = any($2::text[])
          and t.due_at < $3::timestamptz)::int as overdue,
       (select count(*) from public.tasks t where t.team_id = tm.id and t.status = 'completed')::int as completed,
       (select count(*) from public.assistance_requests a where a.kind = 'staffing' and a.for_team_id = tm.id
          and a.status = any($4::text[]))::int as staffing
     from public.teams tm`,
    [open, overdue, at, unresolved],
  );
  const byId = new Map(perTeam.map((t) => [t.id, t]));
  const teams = TEAMS.map((t) => {
    const row = byId.get(t.id);
    return {
      teamId: t.id,
      name: row?.name ?? t.name,
      status: row?.status === 'inactive' ? ('inactive' as const) : ('active' as const),
      members: row?.members ?? 0,
      openTasks: row?.open ?? 0,
      blockedTasks: row?.blocked ?? 0,
      overdueTasks: row?.overdue ?? 0,
      completedTasks: row?.completed ?? 0,
      staffingRequests: row?.staffing ?? 0,
    };
  });

  return {
    generatedAt: at,
    registrations: {
      total: totals.total!,
      approved: totals.approved!,
      pending: totals.pending!,
      checkedIn: totals.checked_in!,
    },
    volunteers: { active: totals.volunteers! },
    tasks: {
      open: totals.open!,
      completed: totals.completed!,
      overdue: totals.overdue!,
      blocked: totals.blocked!,
      awaitingReview: totals.review!,
    },
    assistance: { pending: totals.unresolved!, escalated: totals.escalated! },
    teams,
  };
}

export const getDashboardStats = callable(
  FUNCTION_NAMES.getDashboardStats,
  getDashboardStatsInput,
  async ({ actor }) => {
    if (!isSuperAdmin(actor)) throw permissionDenied('Only Super Admin can view the event dashboard.');
    return computeDashboardStats();
  },
);
