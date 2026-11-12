import { isStaff, type Actor, type Role, type TaskStatus, type TaskStateView } from '@isf/shared';
import { isUuid, one, type Sql } from '../core/db';
import { failedPrecondition, notFound } from '../core/errors';

interface TaskRow {
  id: string;
  title: string;
  team_id: string;
  status: TaskStatus;
  priority: string;
  assignee_ids: string[];
  responsible_faculty_id: string | null;
  responsible_faculty_name: string | null;
  requires_acknowledgement: boolean;
  requires_review: boolean;
  start_at: Date | null;
  due_at: Date | null;
  version: number;
}

export function taskView(row: TaskRow): TaskStateView {
  return {
    status: row.status,
    teamId: row.team_id,
    assigneeIds: row.assignee_ids ?? [],
    responsibleFacultyId: row.responsible_faculty_id,
    requiresAcknowledgement: row.requires_acknowledgement === true,
    requiresReview: row.requires_review !== false,
  };
}

/** Load and lock a task for the rest of the transaction. */
export async function readTask(tx: Sql, taskId: string): Promise<TaskRow> {
  const row = isUuid(taskId)
    ? await one<TaskRow>(tx, `select * from public.tasks where id = $1::uuid for update`, [taskId])
    : null;
  if (!row) throw notFound('Task not found.');
  return row;
}

/** Append-only task history (§9.3: every transition is recorded). */
export async function recordTaskHistory(
  tx: Sql,
  taskId: string,
  entry: {
    action: string;
    previousStatus: TaskStatus | null;
    newStatus: TaskStatus | null;
    actor: Actor;
    comment?: string | null;
  },
): Promise<void> {
  await tx.query(
    `insert into public.task_history (task_id, action, previous_status, new_status, actor_uid, actor_role, comment)
     values ($1::uuid, $2, $3, $4, $5, $6, $7)`,
    [
      taskId,
      entry.action,
      entry.previousStatus,
      entry.newStatus,
      entry.actor.uid,
      entry.actor.role,
      entry.comment ?? null,
    ],
  );
}

interface AssigneeRow {
  id: string;
  display_name: string;
  role: string;
  account_status: string;
  member_team_ids: string[];
  lead_team_ids: string[];
}

/** Users who may be assigned team work: active staff who belong to the team. Returns their ids in input order. */
export async function readAssignees(tx: Sql, teamId: string, uids: readonly string[]): Promise<string[]> {
  if (uids.length === 0) return [];
  if (!uids.every(isUuid)) throw notFound('One of the selected volunteers does not exist.');
  const rows = await tx.query<AssigneeRow>(
    `select id, display_name, role, account_status, member_team_ids, lead_team_ids
     from public.profiles where id = any($1::uuid[])`,
    [uids],
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const uid of uids) {
    const s = byId.get(uid);
    if (!s) throw notFound('One of the selected volunteers does not exist.');
    const inTeam = s.member_team_ids.includes(teamId) || s.lead_team_ids.includes(teamId);
    // Event staff only: a former volunteer who became a visitor or juror keeps old team ids.
    if (s.account_status !== 'active' || !isStaff(s.role as Role) || !inTeam) {
      throw failedPrecondition(`${s.display_name || 'A selected user'} is not an active member of this team.`);
    }
  }
  return [...uids];
}

export async function readFaculty(tx: Sql, facultyUserId: string): Promise<{ id: string; display_name: string }> {
  const row = isUuid(facultyUserId)
    ? await one<{ id: string; display_name: string; role: string; account_status: string }>(
        tx,
        `select id, display_name, role, account_status from public.profiles where id = $1::uuid`,
        [facultyUserId],
      )
    : null;
  if (!row || row.role !== 'faculty' || row.account_status !== 'active') {
    throw failedPrecondition('Choose an active Faculty Coordinator.');
  }
  return row;
}

export async function teamSupervisors(tx: Sql, teamId: string): Promise<{ leads: string[]; faculty: string[] }> {
  const team = await one<{ lead_user_ids: string[]; faculty_coordinator_ids: string[] }>(
    tx,
    `select lead_user_ids, faculty_coordinator_ids from public.teams where id = $1`,
    [teamId],
  );
  return { leads: team?.lead_user_ids ?? [], faculty: team?.faculty_coordinator_ids ?? [] };
}

export async function addTaskAssignments(
  tx: Sql,
  taskId: string,
  teamId: string,
  uids: readonly string[],
  actor: Actor,
) {
  for (const uid of uids) {
    await tx.query(
      `insert into public.task_assignments (task_id, team_id, volunteer_user_id, status, assigned_by)
       values ($1::uuid, $2, $3::uuid, 'active', $4)`,
      [taskId, teamId, uid, actor.uid],
    );
  }
}

export const isTerminal = (status: TaskStatus) => status === 'completed' || status === 'cancelled';
