import {
  canManageTeamTasks,
  createTaskInput,
  evaluateTaskAction,
  FUNCTION_NAMES,
  type TaskMutationResponse,
  type TaskStatus,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { one } from '../core/db';
import { fromRejection, notFound, permissionDenied } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { enqueueNotification } from '../core/notify';
import { addTaskAssignments, readAssignees, readFaculty, recordTaskHistory } from './common';

/**
 * Create a task with priority, deadline, location, assignees and a responsible
 * faculty coordinator (§10.4). Super Admin for any team; Team Leads only for
 * the teams they lead (§4 "Team scope").
 */
export const createTask = callable(FUNCTION_NAMES.createTask, createTaskInput, async ({ actor, data }) => {
  if (!canManageTeamTasks(actor, data.teamId)) throw permissionDenied('You can only create tasks for teams you lead.');
  return runOnce(actor.uid, FUNCTION_NAMES.createTask, data.operationId, async (tx) => {
    const team = await one<{ faculty_coordinator_ids: string[] }>(
      tx,
      `select faculty_coordinator_ids from public.teams where id = $1`,
      [data.teamId],
    );
    if (!team) throw notFound('Team not found.');
    const facultyId = data.responsibleFacultyId ?? team.faculty_coordinator_ids[0] ?? null;
    const faculty = facultyId ? await readFaculty(tx, facultyId) : null;
    const assigneeIds = await readAssignees(tx, data.teamId, [...new Set(data.assigneeIds)]);

    let status: TaskStatus = 'draft';
    if (data.publish) {
      const decision = evaluateTaskAction(
        {
          status: 'draft',
          teamId: data.teamId,
          assigneeIds,
          responsibleFacultyId: facultyId,
          requiresAcknowledgement: data.requiresAcknowledgement,
          requiresReview: data.requiresReview,
        },
        'publish',
        actor,
      );
      if (!decision.ok) throw fromRejection(decision);
      status = decision.to;
    }
    const created = await one<{ id: string }>(
      tx,
      `insert into public.tasks (title, description, team_id, venue_id, location_text, priority, status,
         requires_acknowledgement, requires_review, start_at, due_at, responsible_faculty_id, responsible_faculty_name,
         assignee_ids, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::timestamptz, $11::timestamptz, $12::uuid, $13, $14::uuid[], $15)
       returning id`,
      [
        data.title,
        data.description,
        data.teamId,
        data.venueId ?? null,
        data.locationText ?? null,
        data.priority,
        status,
        data.requiresAcknowledgement,
        data.requiresReview,
        data.startAt ?? null,
        data.dueAt ?? null,
        facultyId,
        faculty?.display_name ?? null,
        assigneeIds,
        actor.uid,
      ],
    );
    const taskId = created!.id;
    await addTaskAssignments(tx, taskId, data.teamId, assigneeIds, actor);
    if (facultyId) {
      await tx.query(
        `insert into public.coordinator_assignments (scope_type, scope_id, team_id, faculty_user_id, status, assigned_by)
         values ('task', $1, $2, $3::uuid, 'active', $4)`,
        [taskId, data.teamId, facultyId, actor.uid],
      );
    }
    await recordTaskHistory(tx, taskId, { action: 'created', previousStatus: null, newStatus: status, actor });
    await auditInTransaction(tx, {
      actor,
      action: 'task.created',
      entityType: 'task',
      entityId: taskId,
      details: { teamId: data.teamId, status, assignees: assigneeIds.length },
    });
    if (status !== 'draft') {
      await enqueueNotification(tx, {
        recipientUids: assigneeIds,
        type: 'task_assigned',
        entityType: 'task',
        entityId: taskId,
      });
      await enqueueNotification(tx, {
        recipientUids: [facultyId],
        type: 'supervision_assigned',
        entityType: 'task',
        entityId: taskId,
      });
    }
    return { taskId, status, version: 1 } satisfies TaskMutationResponse;
  });
});
