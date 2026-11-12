/**
 * Tasks (§9). Reads are scoped by RLS (assignee, team scope, coordinator);
 * every change goes through the `api` Edge Function. Evidence photos go to the
 * private `evidence` Storage bucket under the assignee's own folder.
 */
import {
  EVIDENCE_BUCKET,
  FUNCTION_NAMES,
  type ApproveTaskInput,
  type AssignTaskInput,
  type CreateTaskInput,
  type ReassignCoordinatorInput,
  type TaskMutationResponse,
  type TaskStatus,
  type UpdateTaskInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, strings, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import type { TaskHistoryModel, TaskModel, TaskScope } from './models';

function mapTask(d: Row): TaskModel {
  const submission = (d.submission ?? null) as { note?: unknown; evidencePaths?: unknown } | null;
  return {
    id: String(d.id),
    title: String(d.title ?? ''),
    description: String(d.description ?? ''),
    teamId: String(d.team_id ?? ''),
    locationText: (d.location_text as string | null) ?? null,
    priority: (d.priority as TaskModel['priority']) ?? 'medium',
    status: (d.status as TaskStatus) ?? 'draft',
    requiresAcknowledgement: d.requires_acknowledgement === true,
    requiresReview: d.requires_review !== false,
    startAt: iso(d.start_at),
    dueAt: iso(d.due_at),
    responsibleFacultyId: (d.responsible_faculty_id as string | null) ?? null,
    responsibleFacultyName: (d.responsible_faculty_name as string | null) ?? null,
    assigneeIds: strings(d.assignee_ids),
    blockedReason: (d.blocked_reason as string | null) ?? null,
    reviewNote: (d.review_note as string | null) ?? null,
    submissionNote: typeof submission?.note === 'string' ? submission.note : null,
    evidencePaths: strings(submission?.evidencePaths),
    version: Number(d.version ?? 1),
    updatedAt: iso(d.updated_at),
  };
}

export const tasksRepository = {
  subscribeList(scope: TaskScope, uid: string): Subscribe<TaskModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'tasks', ...(scope.kind === 'team' ? { filter: `team_id=eq.${scope.teamId}` } : {}) }],
        async () => {
          const base = getSupabase().from('tasks').select('*');
          const q =
            scope.kind === 'mine'
              ? base.contains('assignee_ids', [uid])
              : scope.kind === 'team'
                ? base.eq('team_id', scope.teamId)
                : scope.kind === 'coordinated'
                  ? base.eq('responsible_faculty_id', uid)
                  : base.order('created_at', { ascending: false }).limit(300);
          return unwrapRows(await q).map(mapTask);
        },
        onNext,
        onError,
      );
  },

  subscribeOne(taskId: string): Subscribe<TaskModel | null> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'tasks', filter: `id=eq.${taskId}` }],
        async () => {
          const row = unwrap(await getSupabase().from('tasks').select('*').eq('id', taskId).maybeSingle());
          return row ? mapTask(row) : null;
        },
        onNext,
        onError,
      );
  },

  subscribeHistory(taskId: string): Subscribe<TaskHistoryModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'task_history', filter: `task_id=eq.${taskId}` }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('task_history')
              .select('*')
              .eq('task_id', taskId)
              .order('at', { ascending: false })
              .limit(100),
          ).map((v) => ({
            id: String(v.id),
            action: String(v.action),
            previousStatus: (v.previous_status as TaskStatus | null) ?? null,
            newStatus: (v.new_status as TaskStatus | null) ?? null,
            actorUid: String(v.actor_uid),
            actorRole: String(v.actor_role ?? ''),
            comment: (v.comment as string | null) ?? null,
            at: iso(v.at),
          })),
        onNext,
        onError,
      );
  },

  /** Upload an evidence photo to the caller's folder; returns its storage path. */
  async uploadEvidence(taskId: string, uid: string, uri: string): Promise<string> {
    // React Native uploads reliably as an ArrayBuffer (Blob bodies can arrive empty).
    const bytes = await (await fetch(uri)).arrayBuffer();
    const path = `taskEvidence/${taskId}/${uid}/${Date.now()}.jpg`;
    unwrap(
      await getSupabase()
        .storage.from(EVIDENCE_BUCKET)
        .upload(path, bytes, { contentType: 'image/jpeg', upsert: false }),
    );
    return path;
  },

  /** A short-lived signed URL (the bucket is private; RLS checks the task). */
  async evidenceUrl(path: string): Promise<string> {
    const signed = unwrap(
      await getSupabase()
        .storage.from(EVIDENCE_BUCKET)
        .createSignedUrl(path, 60 * 60),
    );
    if (!signed) throw new Error('No signed URL returned');
    return signed.signedUrl;
  },

  create: (input: CreateTaskInput) =>
    callFunction<CreateTaskInput, TaskMutationResponse>(FUNCTION_NAMES.createTask, input),
  update: (input: UpdateTaskInput) =>
    callFunction<UpdateTaskInput, TaskMutationResponse>(FUNCTION_NAMES.updateTask, input),
  assign: (input: AssignTaskInput) =>
    callFunction<AssignTaskInput, TaskMutationResponse>(FUNCTION_NAMES.assignTask, input),
  review: (input: ApproveTaskInput) =>
    callFunction<ApproveTaskInput, TaskMutationResponse>(FUNCTION_NAMES.approveTask, input),
  reassignCoordinator: (input: ReassignCoordinatorInput) =>
    callFunction<ReassignCoordinatorInput, { ok: true; tasksMoved: number }>(FUNCTION_NAMES.reassignCoordinator, input),
};
