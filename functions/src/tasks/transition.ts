import {
  addTaskNoteInput,
  approveTaskInput,
  canReadTask,
  evaluateTaskAction,
  FUNCTION_NAMES,
  transitionTaskInput,
  type TaskMutationResponse,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { failedPrecondition, fromRejection, invalidArgument, notFound } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { enqueueNotification } from '../core/notify';
import { readTask, recordTaskHistory, taskView, teamSupervisors } from './common';

/**
 * Move a task through its lifecycle (§9.3) — every action except review.
 * The shared state machine decides who may do what; invalid transitions are
 * rejected. Assignee actions are idempotent per operationId so the app can
 * queue them offline.
 */
export const transitionTask = callable(FUNCTION_NAMES.transitionTask, transitionTaskInput, async ({ actor, data }) =>
  runOnce(actor.uid, FUNCTION_NAMES.transitionTask, data.operationId, async (tx) => {
    const task = await readTask(tx, data.taskId);
    const view = taskView(task);
    if (!canReadTask(actor, view)) throw notFound('Task not found.');
    if (data.expectedStatus && data.expectedStatus !== view.status) {
      throw failedPrecondition(
        `This task is now ${view.status.replace('_', ' ')}. Refresh to see the latest.`,
        'status_conflict',
      );
    }
    const decision = evaluateTaskAction(view, data.action, actor, data.comment);
    if (!decision.ok) throw fromRejection(decision);

    let submission: string | null = null;
    if (data.action === 'submit') {
      // Only photos this assignee uploaded for this task (Storage policies enforce the same path).
      const prefix = `taskEvidence/${task.id}/${actor.uid}/`;
      if ((data.evidencePaths ?? []).some((p) => !p.startsWith(prefix))) {
        throw invalidArgument('Evidence must be photos you attached to this task.', 'evidencePaths');
      }
      submission = JSON.stringify({
        note: data.comment,
        evidencePaths: data.evidencePaths ?? [],
        submittedAt: new Date().toISOString(),
        submittedBy: actor.uid,
      });
    }
    const version = task.version + 1;
    await tx.query(
      `update public.tasks set status = $2, version = $3, updated_at = now(),
         blocked_reason = case $4 when 'block' then $5 when 'unblock' then null else blocked_reason end,
         submission = coalesce($6::jsonb, submission),
         completed_at = case when $2 = 'completed' then now() else completed_at end
       where id = $1::uuid`,
      [task.id, decision.to, version, data.action, data.comment ?? null, submission],
    );
    await recordTaskHistory(tx, task.id, {
      action: data.action,
      previousStatus: view.status,
      newStatus: decision.to,
      actor,
      comment: data.comment ?? null,
    });

    const notify = (
      recipientUids: readonly (string | null)[],
      type: Parameters<typeof enqueueNotification>[1]['type'],
    ) => enqueueNotification(tx, { recipientUids, type, entityType: 'task', entityId: task.id });
    const supervisors = ['submit', 'block'].includes(data.action) ? await teamSupervisors(tx, view.teamId) : null;
    const reviewers = [view.responsibleFacultyId, ...(supervisors?.faculty ?? [])];
    switch (data.action) {
      case 'publish':
        await notify(view.assigneeIds, 'task_assigned');
        await notify([view.responsibleFacultyId], 'supervision_assigned');
        break;
      case 'submit':
        await notify(reviewers, 'task_review_requested');
        break;
      case 'block':
        await notify([...reviewers, ...(supervisors?.leads ?? [])], 'task_blocked');
        break;
      case 'cancel':
        await notify(view.assigneeIds, 'task_changed');
        await auditInTransaction(tx, {
          actor,
          action: 'task.cancelled',
          entityType: 'task',
          entityId: task.id,
          details: { reason: data.comment ?? null },
        });
        break;
      default:
        break;
    }
    return { taskId: task.id, status: decision.to, version } satisfies TaskMutationResponse;
  }),
);

/** Approve or request changes on a submitted task (§6.4, §9.3). Never queued offline. */
export const approveTask = callable(FUNCTION_NAMES.approveTask, approveTaskInput, async ({ actor, data }) =>
  db().transaction(async (tx) => {
    const task = await readTask(tx, data.taskId);
    const view = taskView(task);
    if (!canReadTask(actor, view)) throw notFound('Task not found.');
    const decision = evaluateTaskAction(view, data.decision, actor, data.comment);
    if (!decision.ok) throw fromRejection(decision);
    const version = task.version + 1;
    await tx.query(
      `update public.tasks set status = $2, review_note = $3, version = $4, updated_at = now(),
         completed_at = case when $2 = 'completed' then now() else completed_at end
       where id = $1::uuid`,
      [task.id, decision.to, data.comment ?? null, version],
    );
    await recordTaskHistory(tx, task.id, {
      action: data.decision,
      previousStatus: view.status,
      newStatus: decision.to,
      actor,
      comment: data.comment ?? null,
    });
    await auditInTransaction(tx, {
      actor,
      action: data.decision === 'approve' ? 'task.approved' : 'task.changes_requested',
      entityType: 'task',
      entityId: task.id,
      details: { comment: data.comment ?? null },
    });
    await enqueueNotification(tx, {
      recipientUids: view.assigneeIds,
      type: 'task_review_result',
      entityType: 'task',
      entityId: task.id,
    });
    return { taskId: task.id, status: decision.to, version } satisfies TaskMutationResponse;
  }),
);

/** Progress note on a task (assignees report progress; supervisors add notes). Queueable. */
export const addTaskNote = callable(FUNCTION_NAMES.addTaskNote, addTaskNoteInput, async ({ actor, data }) =>
  runOnce(actor.uid, FUNCTION_NAMES.addTaskNote, data.operationId, async (tx) => {
    const task = await readTask(tx, data.taskId);
    const view = taskView(task);
    if (!canReadTask(actor, view)) throw notFound('Task not found.');
    await recordTaskHistory(tx, task.id, {
      action: 'note',
      previousStatus: view.status,
      newStatus: view.status,
      actor,
      comment: data.note,
    });
    await tx.query(`update public.tasks set updated_at = now() where id = $1::uuid`, [task.id]);
    return { ok: true as const };
  }),
);
