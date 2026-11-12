/**
 * Task lifecycle (§9.3): Draft → Assigned → Accepted (if required) →
 * In Progress → Blocked | Submitted for Review → Completed; Cancelled when
 * authorised. Every transition defines who may perform it, whether a reason is
 * required, and which statuses it applies to.
 */
import type { TaskStatus } from '../constants';
import {
  type Actor,
  canManageTeamTasks,
  canReviewTask,
  canSuperviseTeam,
  isTaskAssignee,
  type TaskAccessView,
} from '../permissions';
import type { ReviewDecision, TaskAction } from '../schemas/operations';
import { hasReason, reject, type Rejection } from './result';

export interface TaskStateView extends TaskAccessView {
  status: TaskStatus;
  requiresAcknowledgement: boolean;
  requiresReview: boolean;
}

export type AnyTaskAction = TaskAction | ReviewDecision;

type Who = 'assignee' | 'manager' | 'supervisor' | 'reviewer';

interface TaskRule {
  action: AnyTaskAction;
  from: readonly TaskStatus[];
  to: TaskStatus;
  who: readonly Who[];
  reasonRequired: boolean;
  /** Extra precondition; returns an error message when not met. */
  guard?: (task: TaskStateView) => string | null;
}

const NON_TERMINAL: readonly TaskStatus[] = ['draft', 'assigned', 'accepted', 'in_progress', 'blocked', 'submitted'];

const TASK_RULES: readonly TaskRule[] = [
  {
    action: 'publish',
    from: ['draft'],
    to: 'assigned',
    who: ['manager'],
    reasonRequired: false,
    guard: (t) =>
      t.assigneeIds.length === 0
        ? 'Assign at least one volunteer before publishing the task.'
        : !t.responsibleFacultyId
          ? 'Every active task needs a responsible faculty coordinator.'
          : null,
  },
  {
    action: 'acknowledge',
    from: ['assigned'],
    to: 'accepted',
    who: ['assignee'],
    reasonRequired: false,
    guard: (t) => (t.requiresAcknowledgement ? null : 'This task does not need acknowledgement; start it instead.'),
  },
  {
    action: 'start',
    from: ['assigned', 'accepted'],
    to: 'in_progress',
    who: ['assignee'],
    reasonRequired: false,
    guard: (t) =>
      t.status === 'assigned' && t.requiresAcknowledgement ? 'Acknowledge the task before starting it.' : null,
  },
  { action: 'block', from: ['in_progress'], to: 'blocked', who: ['assignee'], reasonRequired: true },
  {
    action: 'unblock',
    from: ['blocked'],
    to: 'in_progress',
    who: ['assignee', 'manager', 'supervisor'],
    reasonRequired: false,
  },
  {
    action: 'submit',
    from: ['in_progress'],
    to: 'submitted',
    who: ['assignee'],
    reasonRequired: true,
    guard: (t) => (t.requiresReview ? null : 'This task does not need review; mark it complete instead.'),
  },
  {
    action: 'complete',
    from: ['in_progress'],
    to: 'completed',
    who: ['assignee'],
    reasonRequired: false,
    guard: (t) => (t.requiresReview ? 'This task needs review; submit it for review instead.' : null),
  },
  { action: 'approve', from: ['submitted'], to: 'completed', who: ['reviewer'], reasonRequired: false },
  { action: 'request_changes', from: ['submitted'], to: 'in_progress', who: ['reviewer'], reasonRequired: true },
  { action: 'cancel', from: NON_TERMINAL, to: 'cancelled', who: ['manager'], reasonRequired: true },
];

function actorIs(who: Who, actor: Actor, task: TaskStateView): boolean {
  switch (who) {
    case 'assignee':
      return isTaskAssignee(actor, task);
    case 'manager':
      return canManageTeamTasks(actor, task.teamId);
    case 'supervisor':
      return canSuperviseTeam(actor, task.teamId) || task.responsibleFacultyId === actor.uid;
    case 'reviewer':
      return canReviewTask(actor, task);
  }
}

type TaskDecision = { ok: true; to: TaskStatus } | Rejection;

export function evaluateTaskAction(
  task: TaskStateView,
  action: AnyTaskAction,
  actor: Actor,
  comment?: string | null,
): TaskDecision {
  const rule = TASK_RULES.find((r) => r.action === action);
  if (!rule) return reject('invalid_transition', `Unknown task action "${action}".`);
  if (!rule.from.includes(task.status)) {
    return reject(
      'invalid_transition',
      `Cannot ${action.replace('_', ' ')} a task that is ${task.status.replace('_', ' ')}.`,
    );
  }
  if (!rule.who.some((w) => actorIs(w, actor, task))) {
    return reject('forbidden', `You are not allowed to ${action.replace('_', ' ')} this task.`);
  }
  if (rule.reasonRequired && !hasReason(comment)) {
    return reject('reason_required', `Please add a note to ${action.replace('_', ' ')} this task.`);
  }
  const guardError = rule.guard?.(task);
  if (guardError) return reject('precondition_failed', guardError);
  return { ok: true, to: rule.to };
}

/** Actions the actor could take now (a reason may still be required). */
export function availableTaskActions(task: TaskStateView, actor: Actor): AnyTaskAction[] {
  return TASK_RULES.filter((rule) => evaluateTaskAction(task, rule.action, actor, 'placeholder reason').ok).map(
    (rule) => rule.action,
  );
}

export const taskActionRequiresReason = (action: AnyTaskAction): boolean =>
  TASK_RULES.find((r) => r.action === action)?.reasonRequired ?? false;
