import {
  assignTaskInput,
  canManageTeamTasks,
  FUNCTION_NAMES,
  updateTaskInput,
  type TaskMutationResponse,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { failedPrecondition, notFound } from '../core/errors';
import { enqueueNotification } from '../core/notify';
import { addTaskAssignments, isTerminal, readAssignees, readTask, recordTaskHistory, taskView } from './common';

/** Editable task fields → columns. */
const COLUMNS = {
  title: 'title',
  description: 'description',
  venueId: 'venue_id',
  locationText: 'location_text',
  priority: 'priority',
  requiresAcknowledgement: 'requires_acknowledgement',
  requiresReview: 'requires_review',
  startAt: 'start_at',
  dueAt: 'due_at',
} as const;

/** Edit task details (Super Admin, or the lead of the task's team). */
export const updateTask = callable(FUNCTION_NAMES.updateTask, updateTaskInput, async ({ actor, data }) => {
  return db().transaction(async (tx) => {
    const task = await readTask(tx, data.taskId);
    const view = taskView(task);
    // Unrelated users get "not found" so task IDs cannot be probed (§13.5).
    if (!canManageTeamTasks(actor, view.teamId)) throw notFound('Task not found.');
    if (isTerminal(view.status)) throw failedPrecondition('Completed or cancelled tasks cannot be edited.');
    if (data.expectedVersion !== undefined && data.expectedVersion !== task.version) {
      throw failedPrecondition('This task changed since you opened it. Refresh and try again.', 'version_conflict');
    }
    const f = data.fields;
    const start = f.startAt === undefined ? task.start_at : f.startAt ? new Date(f.startAt) : null;
    const due = f.dueAt === undefined ? task.due_at : f.dueAt ? new Date(f.dueAt) : null;
    if (start && due && new Date(due).getTime() <= new Date(start).getTime()) {
      throw failedPrecondition('Due time must be after start time.');
    }
    const values: unknown[] = [task.id];
    const sets = Object.entries(f).map(([key, value]) => {
      values.push(value ?? null);
      const column = COLUMNS[key as keyof typeof COLUMNS];
      return `${column} = $${values.length}${column.endsWith('_at') ? '::timestamptz' : ''}`;
    });
    if (f.dueAt !== undefined) sets.push('overdue_notified_at = null');
    const version = task.version + 1;
    await tx.query(
      `update public.tasks set ${[...sets, `version = ${version}`, 'updated_at = now()'].join(', ')} where id = $1::uuid`,
      values,
    );
    await recordTaskHistory(tx, task.id, {
      action: 'updated',
      previousStatus: view.status,
      newStatus: view.status,
      actor,
      comment: `Changed: ${Object.keys(f).join(', ')}`,
    });
    if (view.status !== 'draft') {
      await enqueueNotification(tx, {
        recipientUids: view.assigneeIds,
        type: 'task_changed',
        entityType: 'task',
        entityId: task.id,
      });
    }
    return { taskId: task.id, status: view.status, version } satisfies TaskMutationResponse;
  });
});

/**
 * Set the task's volunteers (§10.4 "assign volunteers … reassign tasks").
 * Removed assignees' records are ended, never deleted (§9, rule 4).
 */
export const assignTask = callable(FUNCTION_NAMES.assignTask, assignTaskInput, async ({ actor, data }) => {
  return db().transaction(async (tx) => {
    const task = await readTask(tx, data.taskId);
    const view = taskView(task);
    if (!canManageTeamTasks(actor, view.teamId)) throw notFound('Task not found.');
    if (isTerminal(view.status)) throw failedPrecondition('Completed or cancelled tasks cannot be reassigned.');
    const next = [...new Set(data.volunteerUserIds)];
    if (view.status !== 'draft' && next.length === 0) {
      throw failedPrecondition('An active task needs at least one assignee. Cancel it instead.');
    }
    const removed = view.assigneeIds.filter((u) => !next.includes(u));
    const added = await readAssignees(
      tx,
      view.teamId,
      next.filter((u) => !view.assigneeIds.includes(u)),
    );
    if (removed.length === 0 && added.length === 0) {
      return { taskId: task.id, status: view.status, version: task.version } satisfies TaskMutationResponse;
    }

    if (removed.length > 0) {
      await tx.query(
        `update public.task_assignments set status = 'ended', ended_at = now(), ended_by = $3, end_reason = $4
         where task_id = $1::uuid and status = 'active' and volunteer_user_id = any($2::uuid[])`,
        [task.id, removed, actor.uid, data.reason ?? 'Reassigned'],
      );
    }
    await addTaskAssignments(tx, task.id, view.teamId, added, actor);
    const version = task.version + 1;
    await tx.query(
      `update public.tasks set assignee_ids = $2::uuid[], version = $3, updated_at = now() where id = $1::uuid`,
      [task.id, next, version],
    );
    await recordTaskHistory(tx, task.id, {
      action: 'assignees_changed',
      previousStatus: view.status,
      newStatus: view.status,
      actor,
      comment: data.reason ?? null,
    });
    await auditInTransaction(tx, {
      actor,
      action: 'task.assignment_changed',
      entityType: 'task',
      entityId: task.id,
      details: { added: added.join(','), removed: removed.join(','), reason: data.reason ?? null },
    });
    if (view.status !== 'draft') {
      await enqueueNotification(tx, {
        recipientUids: added,
        type: 'task_assigned',
        entityType: 'task',
        entityId: task.id,
      });
      await enqueueNotification(tx, {
        recipientUids: removed,
        type: 'task_changed',
        entityType: 'task',
        entityId: task.id,
      });
    }
    return { taskId: task.id, status: view.status, version } satisfies TaskMutationResponse;
  });
});
