import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/core/db';
import { writeTeamCoordinator, readTeamCoordinator } from '../src/core/coordinators';
import { readMembership, writeMembership } from '../src/core/membership';
import {
  addTaskNote,
  approveTask,
  assignTask,
  createTask,
  reassignCoordinator,
  recordAttendance,
  setTeamMembership,
  transitionTask,
  upsertShift,
} from '../src/tasks';
import { remindUpcomingShifts, scanOverdueTasks } from '../src/tasks/scheduled';
import {
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  outbox,
  row,
  rows,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };
const approvingLead: TestUser = { uid: uid('lead-2'), role: 'lead', caps: ['approveTasks'] };
const otherLead: TestUser = { uid: uid('lead-3'), role: 'lead' };
const vol1: TestUser = { uid: uid('volunteer-1'), role: 'volunteer' };
const vol2: TestUser = { uid: uid('volunteer-2'), role: 'volunteer' };
const outsider: TestUser = { uid: uid('volunteer-9'), role: 'volunteer' };
const faculty: TestUser = { uid: uid('faculty-1'), role: 'faculty' };
const faculty2: TestUser = { uid: uid('faculty-2'), role: 'faculty' };

async function joinTeam(teamId: string, userId: string, role: 'member' | 'lead') {
  await db().transaction(async (tx) =>
    writeMembership(tx, await readMembership(tx, teamId, userId, role), 'add', { uid: 'seed' }),
  );
}

beforeEach(async () => {
  await seedTeams();
  await Promise.all([admin, lead, approvingLead, otherLead, vol1, vol2, outsider, faculty, faculty2].map(createUser));
  await joinTeam('food', vol1.uid, 'member');
  await joinTeam('food', vol2.uid, 'member');
  await joinTeam('media', outsider.uid, 'member');
  await joinTeam('food', lead.uid, 'lead');
  await joinTeam('food', approvingLead.uid, 'lead');
  await joinTeam('media', otherLead.uid, 'lead');
  await db().transaction(async (tx) =>
    writeTeamCoordinator(tx, await readTeamCoordinator(tx, 'food', faculty.uid), faculty.uid, { uid: 'seed' }, null),
  );
});

/** Callers' role and scope are read live from their profile on every call. */
const newTask = (over: Record<string, unknown> = {}) =>
  call(createTask, lead, {
    operationId: opId('t'),
    teamId: 'food',
    title: 'Set up food stalls',
    priority: 'high',
    assigneeIds: [vol1.uid],
    publish: true,
    ...over,
  });

const history = (taskId: string) => rows<{ action: string }>('task_history', { taskId }, 'at');
const task = (id: string) => row<Record<string, unknown>>('tasks', { id });

describe('task definitions (§10.4, §17.1 "team lead manages only permitted team tasks")', () => {
  it('a lead creates and publishes a task for their team; the team coordinator becomes responsible', async () => {
    const res = await newTask();
    expect(res.status).toBe('assigned');
    expect(await task(res.taskId)).toMatchObject({
      teamId: 'food',
      responsibleFacultyId: faculty.uid,
      assigneeIds: [vol1.uid],
    });
    expect((await outbox('task_assigned'))[0]?.recipientUids).toEqual([vol1.uid]);
    expect((await auditEntries('task.created', res.taskId)).length).toBe(1);
  });

  it('a lead cannot create tasks for another team; volunteers cannot create tasks', async () => {
    await expectError(newTask({ teamId: 'media', assigneeIds: [] }), 'permission-denied');
    await expectError(
      call(createTask, vol1, { operationId: opId('v'), teamId: 'food', title: 'My own task' }),
      'permission-denied',
    );
  });

  it('only active team members can be assigned', async () => {
    await expectError(newTask({ assigneeIds: [outsider.uid] }), 'failed-precondition');
  });

  it('cannot publish without a coordinator or assignees', async () => {
    await expectError(newTask({ teamId: 'food', assigneeIds: [] }), 'failed-precondition');
  });
});

describe('task lifecycle (§6.4, §9.3)', () => {
  it('assignee starts and submits; the responsible faculty approves; history is complete', async () => {
    const { taskId } = await newTask();
    await call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('s') });
    await expectError(
      call(transitionTask, vol1, { taskId, action: 'submit', operationId: opId('x') }),
      'invalid-argument',
    );
    await call(transitionTask, vol1, { taskId, action: 'submit', comment: 'Stalls ready', operationId: opId('u') });
    expect((await outbox('task_review_requested'))[0]?.recipientUids).toContain(faculty.uid);
    const res = await call(approveTask, faculty, { taskId, decision: 'approve' });
    expect(res.status).toBe('completed');
    expect((await history(taskId)).map((h) => h.action)).toEqual(['created', 'start', 'submit', 'approve']);
    expect((await auditEntries('task.approved', taskId)).length).toBe(1);
  });

  it('rejects invalid transitions (§17.1)', async () => {
    const { taskId } = await newTask();
    await expectError(
      call(transitionTask, vol1, { taskId, action: 'complete', operationId: opId('a') }),
      'failed-precondition',
    );
    await expectError(call(approveTask, faculty, { taskId, decision: 'approve' }), 'failed-precondition');
    await call(transitionTask, admin, { taskId, action: 'cancel', comment: 'Not needed', operationId: opId('c') });
    await expectError(
      call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('b') }),
      'failed-precondition',
    );
  });

  it('blocks unrelated task modification and hides the task (§13.5)', async () => {
    const { taskId } = await newTask();
    // A teammate who is not assigned cannot even see it.
    await expectError(call(transitionTask, vol2, { taskId, action: 'start', operationId: opId('z') }), 'not-found');
    await expectError(call(transitionTask, outsider, { taskId, action: 'start', operationId: opId('y') }), 'not-found');
    await expectError(call(approveTask, otherLead, { taskId, decision: 'approve' }), 'not-found');
    await expectError(call(addTaskNote, outsider, { taskId, note: 'hi', operationId: opId('n') }), 'not-found');
  });

  it('leads approve only with the approveTasks capability', async () => {
    const { taskId } = await newTask();
    await call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('1') });
    await call(transitionTask, vol1, { taskId, action: 'submit', comment: 'Done', operationId: opId('2') });
    await expectError(call(approveTask, lead, { taskId, decision: 'approve' }), 'permission-denied');
    await expectError(call(approveTask, approvingLead, { taskId, decision: 'request_changes' }), 'invalid-argument');
    const res = await call(approveTask, approvingLead, { taskId, decision: 'request_changes', comment: 'Add signage' });
    expect(res.status).toBe('in_progress');
  });

  it('a queued action replayed with the same operationId applies once', async () => {
    const { taskId } = await newTask();
    const operationId = opId('replay');
    await call(transitionTask, vol1, { taskId, action: 'start', operationId });
    await call(transitionTask, vol1, { taskId, action: 'start', operationId });
    expect((await history(taskId)).filter((h) => h.action === 'start')).toHaveLength(1);
  });

  it('rejects a stale queued action when the task changed meanwhile', async () => {
    const { taskId } = await newTask();
    await call(transitionTask, admin, { taskId, action: 'cancel', comment: 'Plan changed', operationId: opId('c') });
    await expectError(
      call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('q'), expectedStatus: 'assigned' }),
      'failed-precondition',
      /now cancelled/,
    );
  });

  it('blocked tasks notify coordinators and leads; overdue tasks are flagged once', async () => {
    const { taskId } = await newTask({ dueAt: '2026-12-18T04:00:00Z' });
    await call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('1') });
    await call(transitionTask, vol1, { taskId, action: 'block', comment: 'No gas cylinders', operationId: opId('2') });
    expect((await outbox('task_blocked'))[0]?.recipientUids).toEqual(expect.arrayContaining([faculty.uid, lead.uid]));
    const after = new Date('2026-12-18T06:00:00Z');
    expect(await scanOverdueTasks(after)).toBe(1);
    expect(await scanOverdueTasks(after)).toBe(0);
    expect((await outbox('task_overdue')).length).toBe(1);
  });
});

describe('reassignment keeps history (§17.1, §17.3)', () => {
  it('reassigning volunteers ends the previous task assignment', async () => {
    const { taskId } = await newTask();
    await call(assignTask, lead, { taskId, volunteerUserIds: [vol2.uid], reason: 'Shift swap' });
    const records = await rows<Record<string, unknown>>('task_assignments', { taskId });
    expect(records).toHaveLength(2);
    expect(records.find((r) => r.volunteerUserId === vol1.uid)).toMatchObject({
      status: 'ended',
      endReason: 'Shift swap',
    });
    expect(records.find((r) => r.volunteerUserId === vol2.uid)).toMatchObject({ status: 'active' });
    await expectError(call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('o') }), 'not-found');
    await expectError(call(assignTask, lead, { taskId, volunteerUserIds: [] }), 'failed-precondition');
  });

  it('replacing the team coordinator while a task is active moves the task and keeps history', async () => {
    const { taskId } = await newTask();
    await call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('s') });
    const res = await call(reassignCoordinator, admin, {
      scopeType: 'team',
      scopeId: 'food',
      facultyUserId: faculty2.uid,
      reason: 'On leave',
    });
    expect(res.tasksMoved).toBe(1);
    expect((await task(taskId))?.responsibleFacultyId).toBe(faculty2.uid);
    const team = await rows<{ status: string }>('coordinator_assignments', { scopeType: 'team', scopeId: 'food' });
    expect(team.map((d) => d.status).sort()).toEqual(['active', 'ended']);
    const onTask = await rows<{ facultyUserId: string; status: string }>('coordinator_assignments', {
      scopeType: 'task',
      scopeId: taskId,
    });
    expect(onTask.map((d) => [d.facultyUserId, d.status]).sort()).toEqual(
      [
        [faculty.uid, 'ended'],
        [faculty2.uid, 'active'],
      ].sort(),
    );
    // The task continues with the new coordinator; the old one can no longer review it.
    await call(transitionTask, vol1, { taskId, action: 'submit', comment: 'Ready', operationId: opId('r') });
    await expectError(call(approveTask, faculty, { taskId, decision: 'approve' }), 'not-found');
    expect((await call(approveTask, faculty2, { taskId, decision: 'approve' })).status).toBe('completed');
    expect((await auditEntries('coordinator.reassigned', 'food')).length).toBe(1);
  });

  it('only Super Admin reassigns coordinators', async () => {
    await expectError(
      call(reassignCoordinator, lead, {
        scopeType: 'team',
        scopeId: 'food',
        facultyUserId: faculty2.uid,
        reason: 'please',
      }),
      'permission-denied',
    );
  });

  it('a member with open tasks cannot be removed from the team until they are reassigned', async () => {
    await newTask();
    await expectError(
      call(setTeamMembership, admin, { teamId: 'food', userId: vol1.uid, membershipRole: 'member', action: 'remove' }),
      'failed-precondition',
      /open task/,
    );
    const ok = await call(setTeamMembership, admin, {
      teamId: 'food',
      userId: vol2.uid,
      membershipRole: 'member',
      action: 'remove',
      reason: 'Left',
    });
    expect(ok.changed).toBe(true);
    expect((await row('team_memberships', { userId: vol2.uid }))?.status).toBe('ended');
  });
});

describe('shifts and attendance', () => {
  const inWindow = () => {
    const start = new Date(Date.now() + 30 * 60_000);
    return { startAt: start.toISOString(), endAt: new Date(start.getTime() + 2 * 3_600_000).toISOString() };
  };

  it('a lead schedules a shift; the volunteer checks in and out; replays are safe', async () => {
    const { shiftId } = await call(upsertShift, lead, {
      teamId: 'food',
      title: 'Lunch service',
      assigneeIds: [vol1.uid],
      ...inWindow(),
    });
    const operationId = opId('ci');
    expect((await call(recordAttendance, vol1, { shiftId, action: 'check_in', operationId })).status).toBe(
      'checked_in',
    );
    await call(recordAttendance, vol1, { shiftId, action: 'check_in', operationId });
    expect((await call(recordAttendance, vol1, { shiftId, action: 'check_out', operationId: opId('co') })).status).toBe(
      'checked_out',
    );
    expect(await row('attendance', { shiftId, userId: vol1.uid })).toMatchObject({
      status: 'checked_out',
      method: 'self',
      recordedBy: vol1.uid,
    });
  });

  it('volunteers cannot check in far ahead or for others; leads can record absences', async () => {
    const start = new Date(Date.now() + 5 * 3_600_000);
    const { shiftId } = await call(upsertShift, lead, {
      teamId: 'food',
      title: 'Dinner service',
      assigneeIds: [vol1.uid, vol2.uid],
      startAt: start.toISOString(),
      endAt: new Date(start.getTime() + 3_600_000).toISOString(),
    });
    await expectError(
      call(recordAttendance, vol1, { shiftId, action: 'check_in', operationId: opId('e') }),
      'failed-precondition',
      /one hour/,
    );
    await expectError(
      call(recordAttendance, vol1, { shiftId, userId: vol2.uid, action: 'check_in', operationId: opId('o') }),
      'not-found',
    );
    await call(recordAttendance, lead, { shiftId, userId: vol2.uid, action: 'mark_absent', operationId: opId('a') });
    expect((await auditEntries('attendance.recorded', shiftId)).length).toBe(1);
  });

  it('someone who no longer holds a staff role cannot record attendance on an old shift', async () => {
    const { shiftId } = await call(upsertShift, lead, {
      teamId: 'food',
      title: 'Evening clean-up',
      assigneeIds: [vol1.uid],
      ...inWindow(),
    });
    // Demoted (e.g. left the volunteer team): still listed on the shift, but no longer staff.
    await db().query(`update public.profiles set role = 'visitor', member_team_ids = '{}' where id = $1::uuid`, [
      vol1.uid,
    ]);
    await expectError(
      call(recordAttendance, vol1, { shiftId, action: 'check_in', operationId: opId('ex') }),
      'not-found',
    );
    expect(await row('attendance', { shiftId, userId: vol1.uid })).toBeUndefined();
  });

  it('assignees get one reminder before a shift starts', async () => {
    await call(upsertShift, lead, { teamId: 'food', title: 'Tea break', assigneeIds: [vol1.uid], ...inWindow() });
    expect(await remindUpcomingShifts()).toBe(1);
    expect(await remindUpcomingShifts()).toBe(0);
    const reminders = await outbox('shift_reminder');
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.recipientUids).toEqual([vol1.uid]);
  });

  it('leads schedule shifts only for their own team members', async () => {
    await expectError(
      call(upsertShift, otherLead, { teamId: 'food', title: 'Nope', assigneeIds: [], ...inWindow() }),
      'not-found',
    );
    await expectError(
      call(upsertShift, lead, { teamId: 'food', title: 'Wrong member', assigneeIds: [outsider.uid], ...inWindow() }),
      'failed-precondition',
    );
  });
});

describe('task evidence (§9.3)', () => {
  it('a submission only references photos the assignee uploaded for this task', async () => {
    const { taskId } = await newTask();
    await call(transitionTask, vol1, { taskId, action: 'start', operationId: opId('s') });
    await expectError(
      call(transitionTask, vol1, {
        taskId,
        action: 'submit',
        comment: 'Done',
        evidencePaths: [`taskEvidence/other-task/${vol1.uid}/1.jpg`],
        operationId: opId('x'),
      }),
      'invalid-argument',
    );
    await expectError(
      call(transitionTask, vol1, {
        taskId,
        action: 'submit',
        comment: 'Done',
        evidencePaths: [`taskEvidence/${taskId}/${vol1.uid}/../../secret.jpg`],
        operationId: opId('y'),
      }),
      'invalid-argument',
    );
    const own = `taskEvidence/${taskId}/${vol1.uid}/1700000000000.jpg`;
    await call(transitionTask, vol1, {
      taskId,
      action: 'submit',
      comment: 'Done',
      evidencePaths: [own],
      operationId: opId('z'),
    });
    expect((await task(taskId))?.submission).toMatchObject({ evidencePaths: [own] });
  });
});
