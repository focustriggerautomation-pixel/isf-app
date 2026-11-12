import { useMemo } from 'react';
import { FUNCTION_NAMES, QUEUEABLE_TASK_ACTIONS, type AnyTaskAction, type TaskStatus } from '@isf/shared';
import { useSession } from '@/features/auth';
import { callFunction } from '@/lib/supabase';
import { newOperationId } from '@/lib/ids';
import { cacheKey, useCachedLiveQuery, useWriteQueue, type SubmitResult } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { TaskHistoryModel, TaskModel, TaskScope } from '../models';
import { tasksRepository } from '../repository';

const scopeKey = (s: TaskScope) => (s.kind === 'team' ? `team.${s.teamId}` : s.kind);

export function useTasks(scope: TaskScope): Resource<TaskModel[]> {
  const { uid } = useSession();
  const key = scopeKey(scope);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const subscribe = useMemo(() => tasksRepository.subscribeList(scope, uid), [key, uid]);
  return useCachedLiveQuery({
    // The user's own tasks are cached for offline use (§12.1).
    cacheKey: scope.kind === 'mine' ? cacheKey(uid, 'tasks') : null,
    subscribe,
    deps: [key, uid],
  });
}

export function useTask(taskId: string | null): Resource<TaskModel | null> {
  const { uid } = useSession();
  const subscribe = useMemo(() => (taskId ? tasksRepository.subscribeOne(taskId) : null), [taskId]);
  return useCachedLiveQuery({ cacheKey: taskId ? cacheKey(uid, `task.${taskId}`) : null, subscribe, deps: [taskId] });
}

export function useTaskHistory(taskId: string | null): Resource<TaskHistoryModel[]> {
  const subscribe = useMemo(() => (taskId ? tasksRepository.subscribeHistory(taskId) : null), [taskId]);
  return useCachedLiveQuery({ subscribe, deps: [taskId] });
}

/**
 * Run a task action. Assignee actions (acknowledge/start/block/submit/complete)
 * fall back to the offline queue; everything else (publish, unblock by a
 * supervisor, cancel, review) must succeed online (§12.3).
 */
export function useTaskAction() {
  const queue = useWriteQueue();
  return async (
    task: Pick<TaskModel, 'id' | 'title' | 'status'>,
    action: AnyTaskAction,
    comment?: string,
    evidencePaths?: string[],
  ): Promise<SubmitResult<unknown>> => {
    if (action === 'approve' || action === 'request_changes') {
      const result = await tasksRepository.review({ taskId: task.id, decision: action, comment: comment || undefined });
      return { status: 'done', result };
    }
    const payload = {
      taskId: task.id,
      action,
      comment: comment || undefined,
      evidencePaths,
      operationId: newOperationId(),
      expectedStatus: task.status as TaskStatus,
    };
    if ((QUEUEABLE_TASK_ACTIONS as readonly string[]).includes(action)) {
      return queue.submit(FUNCTION_NAMES.transitionTask, payload, `${action.replace('_', ' ')}: ${task.title}`);
    }
    const result = await callFunction(FUNCTION_NAMES.transitionTask, payload);
    return { status: 'done', result };
  };
}

export function useAddTaskNote() {
  const queue = useWriteQueue();
  return (task: Pick<TaskModel, 'id' | 'title'>, note: string) =>
    queue.submit(
      FUNCTION_NAMES.addTaskNote,
      { taskId: task.id, note, operationId: newOperationId() },
      `Note: ${task.title}`,
    );
}
