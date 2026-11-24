/**
 * Role and permission matrix (§4), encoded once and used by both the app
 * (to decide what to show) and the Edge Functions (to decide what to allow).
 * Postgres row-level security mirrors the read side; see docs/permissions.md.
 */
import { HELPDESK_TEAM_ID, STAFF_ROLES, type Capability, type Role } from './constants';
import type { UserScope } from './types/entities';

/** The authenticated caller as seen by business logic. */
export interface Actor {
  uid: string;
  role: Role;
  caps: Capability[];
  scope: UserScope;
}

type Operation = 'R' | 'C' | 'U' | 'A';

/**
 * How far a grant reaches:
 * - `all`: every record
 * - `own`: records about the caller
 * - `assigned`: records the caller is assigned to
 * - `supervised`: teams/tasks the caller coordinates as faculty
 * - `team`: teams the caller leads
 * - `helpdesk`: requests routed to the Registration & Helpdesk team
 */
type GrantScope = 'all' | 'own' | 'assigned' | 'supervised' | 'team' | 'helpdesk';

interface Grant {
  ops: readonly Operation[];
  scope: GrantScope;
  /** Grant applies only when the caller holds this capability ("if authorised"). */
  requiresCap?: Capability;
}

export const RESOURCES = [
  'publicInfo',
  'ownProfile',
  'ownRegistration',
  'registrations',
  'checkins',
  'visitorAssignments',
  'taskDefinitions',
  'taskProgress',
  'taskApproval',
  'teamMembership',
  'facultyAssignments',
  'shiftsAttendance',
  'schedulePublication',
  'announcements',
  'assistanceRequests',
  'rolesPermissions',
  'auditHistory',
  'juryScores',
] as const;
type Resource = (typeof RESOURCES)[number];

const g = (ops: readonly Operation[], scope: GrantScope, requiresCap?: Capability): Grant =>
  requiresCap ? { ops, scope, requiresCap } : { ops, scope };
const none: readonly Grant[] = [];

/** Spec §4, row by row. Audit history is not exposed to non-admins in this release. */
export const PERMISSION_MATRIX: Record<Resource, Record<Role, readonly Grant[]>> = {
  publicInfo: {
    visitor: [g(['R'], 'all')],
    startup: [g(['R'], 'all')],
    speaker: [g(['R'], 'all')],
    volunteer: [g(['R'], 'all')],
    faculty: [g(['R'], 'all')],
    desk: [g(['R'], 'all')],
    lead: [g(['R'], 'all')],
    super_admin: [g(['R', 'U'], 'all')],
    jury: [g(['R'], 'all')],
  },
  ownProfile: {
    visitor: [g(['R', 'U'], 'own')],
    startup: [g(['R', 'U'], 'own')],
    speaker: [g(['R', 'U'], 'own')],
    volunteer: [g(['R', 'U'], 'own')],
    faculty: [g(['R', 'U'], 'own')],
    desk: [g(['R', 'U'], 'own')],
    lead: [g(['R', 'U'], 'own')],
    super_admin: [g(['R', 'U'], 'own')],
    jury: [g(['R', 'U'], 'own')],
  },
  ownRegistration: {
    visitor: [g(['R', 'U'], 'own')],
    startup: [g(['R', 'U'], 'own')],
    speaker: none,
    volunteer: [g(['R'], 'own')],
    faculty: [g(['R'], 'own')],
    desk: [g(['R', 'U'], 'own')],
    lead: [g(['R'], 'own')],
    super_admin: [g(['R', 'U'], 'all')],
    jury: none,
  },
  registrations: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['R'], 'assigned')],
    faculty: [g(['R'], 'supervised')],
    desk: [g(['R'], 'all')],
    lead: [g(['R'], 'team')],
    super_admin: [g(['R', 'U'], 'all')],
    jury: none,
  },
  checkins: {
    visitor: [g(['R'], 'own')],
    startup: [g(['R'], 'own')],
    speaker: none,
    volunteer: none,
    faculty: [g(['R'], 'supervised')],
    desk: [g(['R', 'C'], 'all')],
    lead: [g(['R'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  visitorAssignments: {
    visitor: [g(['R'], 'own')],
    startup: [g(['R'], 'own')],
    speaker: none,
    volunteer: [g(['R'], 'assigned')],
    faculty: [g(['R'], 'supervised')],
    // Every registration desk account assigns volunteers (owner decision, 24 Nov 2026).
    desk: [g(['R', 'C', 'U'], 'all')],
    lead: [g(['R'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  taskDefinitions: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['R'], 'assigned')],
    faculty: [g(['R'], 'supervised')],
    desk: none,
    lead: [g(['R', 'C', 'U'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  taskProgress: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['R', 'U'], 'assigned')],
    faculty: [g(['R', 'U'], 'supervised')],
    desk: none,
    lead: [g(['R', 'U'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  taskApproval: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['C'], 'assigned')],
    faculty: [g(['A'], 'supervised')],
    desk: none,
    lead: [g(['A'], 'team', 'approveTasks')],
    super_admin: [g(['R', 'A', 'U'], 'all')],
    jury: none,
  },
  teamMembership: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['R'], 'own')],
    faculty: [g(['R'], 'supervised')],
    desk: none,
    lead: [g(['R'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  facultyAssignments: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['R'], 'assigned')],
    faculty: [g(['R'], 'own')],
    desk: none,
    lead: [g(['R'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  shiftsAttendance: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: [g(['R', 'U'], 'own')],
    faculty: [g(['R', 'U'], 'supervised')],
    desk: [g(['R', 'U'], 'own')],
    lead: [g(['R', 'C', 'U'], 'team')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  schedulePublication: {
    visitor: [g(['R'], 'all')],
    startup: [g(['R'], 'all')],
    speaker: [g(['R'], 'all')],
    volunteer: [g(['R'], 'all')],
    faculty: [g(['R'], 'all')],
    desk: [g(['R'], 'all')],
    lead: [g(['R'], 'all')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: [g(['R'], 'all')],
  },
  announcements: {
    visitor: [g(['R'], 'all')],
    startup: [g(['R'], 'all')],
    speaker: [g(['R'], 'all')],
    volunteer: [g(['R'], 'all')],
    faculty: [g(['R'], 'all')],
    desk: [g(['R'], 'all')],
    lead: [g(['R'], 'all')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: [g(['R'], 'all')],
  },
  assistanceRequests: {
    visitor: [g(['R', 'C', 'U'], 'own')],
    startup: [g(['R', 'C', 'U'], 'own')],
    speaker: [g(['R', 'C', 'U'], 'own')],
    volunteer: [g(['R', 'U'], 'assigned'), g(['C'], 'own')],
    faculty: [g(['R', 'U'], 'supervised'), g(['C'], 'own')],
    desk: [g(['R', 'U'], 'helpdesk'), g(['C'], 'own')],
    lead: [g(['R', 'U'], 'team'), g(['C'], 'own')],
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  rolesPermissions: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: none,
    faculty: none,
    desk: none,
    lead: none,
    super_admin: [g(['R', 'C', 'U'], 'all')],
    jury: none,
  },
  auditHistory: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: none,
    faculty: none,
    desk: none,
    lead: none,
    super_admin: [g(['R'], 'all')],
    jury: none,
  },
  juryScores: {
    visitor: none,
    startup: none,
    speaker: none,
    volunteer: none,
    faculty: none,
    desk: none,
    lead: none,
    super_admin: [g(['R', 'U'], 'all')],
    jury: [g(['R', 'C', 'U'], 'own')],
  },
};

function hasCap(actor: Pick<Actor, 'caps'>, cap: Capability): boolean {
  return actor.caps.includes(cap);
}

/** Grants of `actor` on `resource` for `op`, honouring capabilities. */
function grantsFor(actor: Pick<Actor, 'role' | 'caps'>, resource: Resource, op: Operation): Grant[] {
  return PERMISSION_MATRIX[resource][actor.role].filter(
    (grant) => grant.ops.includes(op) && (!grant.requiresCap || hasCap(actor, grant.requiresCap)),
  );
}

/** Whether the role may perform `op` on `resource` in at least some scope. */
export function can(actor: Pick<Actor, 'role' | 'caps'>, resource: Resource, op: Operation): boolean {
  return grantsFor(actor, resource, op).length > 0;
}

/** Staff are the five staff roles; visitors and the participant roles (startup, jury, speaker) are not. */
export const isStaff = (role: Role): boolean => (STAFF_ROLES as readonly Role[]).includes(role);
export const isSuperAdmin = (actor: Pick<Actor, 'role'>): boolean => actor.role === 'super_admin';

const leadsTeam = (actor: Actor, teamId: string): boolean =>
  actor.role === 'lead' && actor.scope.leadTeamIds.includes(teamId);
const supervisesTeam = (actor: Actor, teamId: string): boolean =>
  actor.role === 'faculty' && actor.scope.facultyTeamIds.includes(teamId);

// ---------------------------------------------------------------------------
// Domain predicates used by the Edge Functions (and mirrored by the UI)
// ---------------------------------------------------------------------------

export const canManageRoles = (actor: Actor): boolean => can(actor, 'rolesPermissions', 'U');

export const canSearchRegistrations = (actor: Actor): boolean => actor.role === 'desk' || actor.role === 'super_admin';

export const canAssignVisitors = (actor: Actor): boolean => can(actor, 'visitorAssignments', 'C');

/** Create/edit/assign/cancel tasks of a team. */
export const canManageTeamTasks = (actor: Actor, teamId: string): boolean =>
  isSuperAdmin(actor) || leadsTeam(actor, teamId);

/** Faculty, leads and admins who oversee a team. */
export const canSuperviseTeam = (actor: Actor, teamId: string): boolean =>
  isSuperAdmin(actor) || leadsTeam(actor, teamId) || supervisesTeam(actor, teamId);

export interface TaskAccessView {
  teamId: string;
  assigneeIds: readonly string[];
  responsibleFacultyId: string | null;
}

/** Assignment alone is not enough: the caller must still hold a staff role (§17.3). */
export const isTaskAssignee = (actor: Actor, task: TaskAccessView): boolean =>
  isStaff(actor.role) && task.assigneeIds.includes(actor.uid);

export const canReadTask = (actor: Actor, task: TaskAccessView): boolean =>
  isTaskAssignee(actor, task) ||
  canSuperviseTeam(actor, task.teamId) ||
  (actor.role === 'faculty' && task.responsibleFacultyId === actor.uid);

/** Approve or request changes on a submitted task (§9.3, §4 "Task approval"). */
export const canReviewTask = (actor: Actor, task: TaskAccessView): boolean => {
  if (isSuperAdmin(actor)) return true;
  if (actor.role === 'faculty') {
    return task.responsibleFacultyId === actor.uid || supervisesTeam(actor, task.teamId);
  }
  if (actor.role === 'lead') return hasCap(actor, 'approveTasks') && leadsTeam(actor, task.teamId);
  return false;
};

export const canManageShifts = (actor: Actor, teamId: string): boolean => canManageTeamTasks(actor, teamId);

/** Like tasks, an old shift listing is not enough on its own: self-recording needs a staff role (§17.3). */
export const canRecordAttendanceFor = (actor: Actor, teamId: string, targetUid: string): boolean =>
  (targetUid === actor.uid && isStaff(actor.role)) || canSuperviseTeam(actor, teamId);

export const canPublishContent = (actor: Actor): boolean => can(actor, 'schedulePublication', 'C');

/** FAQs and AI Help Desk answers: Super Admin, or staff holding the content-approver capability (R-08). */
export const canPublishHelpdeskContent = (actor: Pick<Actor, 'role' | 'caps'>): boolean =>
  isSuperAdmin(actor) || (isStaff(actor.role) && actor.caps.includes('approveHelpdeskContent'));

export const canExportReports = (actor: Actor): boolean => isSuperAdmin(actor);

export const canReassignCoordinator = (actor: Actor): boolean => isSuperAdmin(actor);

export const canManageTeams = (actor: Actor): boolean => can(actor, 'teamMembership', 'U');

/**
 * Staff who may see the WhatsApp takeover queue and take a conversation (AI Help Desk HR-H-04):
 * the Registration & Helpdesk desk, that team's leads, and Super Admin. Reading and replying
 * are further limited to the staff member holding the conversation (Super Admin may read and close).
 */
export const canHandleWhatsAppTakeovers = (actor: Actor): boolean =>
  isSuperAdmin(actor) || actor.role === 'desk' || leadsTeam(actor, HELPDESK_TEAM_ID);
/** Set up jury rounds, criteria, startups and panels, and see results. */
export const canManageJury = (actor: Pick<Actor, 'role'>): boolean => isSuperAdmin(actor);

/** Score startups in rounds the juror is on the panel of. */
export const isJuror = (actor: Pick<Actor, 'role'>): boolean => actor.role === 'jury';
