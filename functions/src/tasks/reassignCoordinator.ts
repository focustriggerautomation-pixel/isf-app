import { canReassignCoordinator, FUNCTION_NAMES, reassignCoordinatorInput, type TaskStatus } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, type Sql } from '../core/db';
import { failedPrecondition, permissionDenied } from '../core/errors';
import { readTeamCoordinator, writeTeamCoordinator } from '../core/coordinators';
import { enqueueNotification } from '../core/notify';
import { isTerminal, readFaculty, readTask, recordTaskHistory } from './common';

const MAX_TASKS_PER_REASSIGNMENT = 100;

/** End the active task-level coordinator records and start one for the new coordinator. */
async function moveTaskCoordinator(
  tx: Sql,
  taskId: string,
  teamId: string,
  facultyUserId: string,
  actorUid: string,
  reason: string,
) {
  await tx.query(
    `update public.coordinator_assignments set status = 'ended', ended_at = now(), ended_by = $2, end_reason = $3
     where scope_type = 'task' and scope_id = $1 and status = 'active'`,
    [taskId, actorUid, reason],
  );
  await tx.query(
    `insert into public.coordinator_assignments (scope_type, scope_id, team_id, faculty_user_id, status, assigned_by, reason)
     values ('task', $1, $2, $3::uuid, 'active', $4, $5)`,
    [taskId, teamId, facultyUserId, actorUid, reason],
  );
}

/**
 * Replace a faculty coordinator (§9.4): management selects a replacement, the
 * backend validates authority, the active assignment changes, the previous one
 * stays in history, the replacement receives the relevant active tasks, and
 * team leads and volunteers are notified — all in one transaction.
 */
export const reassignCoordinator = callable(
  FUNCTION_NAMES.reassignCoordinator,
  reassignCoordinatorInput,
  async ({ actor, data }) => {
    if (!canReassignCoordinator(actor)) throw permissionDenied('Only Super Admin can reassign faculty coordinators.');

    if (data.scopeType === 'task') {
      return db().transaction(async (tx) => {
        const task = await readTask(tx, data.scopeId);
        const faculty = await readFaculty(tx, data.facultyUserId);
        if (isTerminal(task.status)) throw failedPrecondition('Completed or cancelled tasks keep their coordinator.');
        const previous = task.responsible_faculty_id;
        if (previous === data.facultyUserId)
          throw failedPrecondition('This faculty member already coordinates the task.');
        await moveTaskCoordinator(tx, task.id, task.team_id, data.facultyUserId, actor.uid, data.reason);
        await tx.query(
          `update public.tasks set responsible_faculty_id = $2::uuid, responsible_faculty_name = $3,
             version = version + 1, updated_at = now() where id = $1::uuid`,
          [task.id, data.facultyUserId, faculty.display_name],
        );
        await recordTaskHistory(tx, task.id, {
          action: 'coordinator_changed',
          previousStatus: task.status,
          newStatus: task.status,
          actor,
          comment: data.reason,
        });
        await auditInTransaction(tx, {
          actor,
          action: 'coordinator.reassigned',
          entityType: 'task',
          entityId: task.id,
          details: { from: previous, to: data.facultyUserId, reason: data.reason },
        });
        await enqueueNotification(tx, {
          recipientUids: [data.facultyUserId],
          type: 'supervision_assigned',
          entityType: 'task',
          entityId: task.id,
        });
        await enqueueNotification(tx, {
          recipientUids: [previous, ...task.assignee_ids],
          type: 'task_changed',
          entityType: 'task',
          entityId: task.id,
        });
        return { ok: true as const, tasksMoved: 1 };
      });
    }

    return db().transaction(async (tx) => {
      const state = await readTeamCoordinator(tx, data.scopeId, data.facultyUserId);
      const faculty = await readFaculty(tx, data.facultyUserId);
      const previous = state.current.map((c) => c.facultyUserId);
      if (previous.includes(data.facultyUserId)) {
        throw failedPrecondition('This faculty member already coordinates the team.');
      }
      // Active tasks coordinated by the outgoing coordinator move to the replacement.
      const movable = previous.length
        ? await tx.query<{ id: string; status: TaskStatus; assignee_ids: string[] }>(
            `select id, status, assignee_ids from public.tasks
             where team_id = $1 and responsible_faculty_id = any($2::uuid[])
               and status not in ('completed', 'cancelled')
             for update`,
            [data.scopeId, previous],
          )
        : [];
      if (movable.length > MAX_TASKS_PER_REASSIGNMENT) {
        throw failedPrecondition(
          `Too many active tasks (${movable.length}) to move at once; reassign some tasks individually first.`,
        );
      }
      const replaced = await writeTeamCoordinator(tx, state, data.facultyUserId, actor, data.reason);
      const assignees = new Set<string>();
      for (const t of movable) {
        t.assignee_ids.forEach((u) => assignees.add(u));
        await tx.query(
          `update public.tasks set responsible_faculty_id = $2::uuid, responsible_faculty_name = $3,
             version = version + 1, updated_at = now() where id = $1::uuid`,
          [t.id, data.facultyUserId, faculty.display_name],
        );
        await moveTaskCoordinator(tx, t.id, data.scopeId, data.facultyUserId, actor.uid, data.reason);
        await recordTaskHistory(tx, t.id, {
          action: 'coordinator_changed',
          previousStatus: t.status,
          newStatus: t.status,
          actor,
          comment: data.reason,
        });
      }
      const leads = await tx.query<{ lead_user_ids: string[] }>(
        `select lead_user_ids from public.teams where id = $1`,
        [data.scopeId],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'coordinator.reassigned',
        entityType: 'team',
        entityId: data.scopeId,
        details: { from: previous.join(','), to: data.facultyUserId, tasksMoved: movable.length, reason: data.reason },
      });
      await enqueueNotification(tx, {
        recipientUids: [data.facultyUserId],
        type: 'supervision_assigned',
        entityType: 'team',
        entityId: data.scopeId,
      });
      await enqueueNotification(tx, {
        recipientUids: [...replaced, ...(leads[0]?.lead_user_ids ?? []), ...assignees],
        type: 'task_changed',
        entityType: 'team',
        entityId: data.scopeId,
      });
      return { ok: true as const, tasksMoved: movable.length };
    });
  },
);
