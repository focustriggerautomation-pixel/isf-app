import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/core/db';
import { readTeamCoordinator, writeTeamCoordinator } from '../src/core/coordinators';
import { readMembership, writeMembership } from '../src/core/membership';
import { createAssistanceRequest } from '../src/assignments';
import { checkIn, searchRegistrations } from '../src/checkin';
import { createRegistration } from '../src/registrations';
import { exportReport, getDashboardStats } from '../src/reports';
import { computeDashboardStats } from '../src/reports/dashboard';
import { createTask, transitionTask } from '../src/tasks';
import {
  approve,
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  row,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin', displayName: 'Admin One' };
const desk: TestUser = { uid: uid('desk-1'), role: 'desk', displayName: 'Desk One' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead', displayName: 'Lead One' };
const vol: TestUser = {
  uid: uid('volunteer-1'),
  role: 'volunteer',
  displayName: 'Volunteer One',
  phone: '+919800000001',
};
const faculty: TestUser = { uid: uid('faculty-1'), role: 'faculty', displayName: 'Faculty One' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const visitor2: TestUser = { uid: uid('visitor-2'), role: 'visitor' };

async function join(teamId: string, userId: string, role: 'member' | 'lead') {
  await db().transaction(async (tx) =>
    writeMembership(tx, await readMembership(tx, teamId, userId, role), 'add', { uid: 'seed' }),
  );
}

async function register(user: TestUser, name: string, extra: Record<string, unknown> = {}) {
  return call(createRegistration, user, {
    operationId: opId('r'),
    fullName: name,
    category: 'student',
    organisation: 'GIET',
    phone: '+919876543210',
    ...extra,
  });
}

beforeEach(async () => {
  await seedTeams();
  await Promise.all([admin, desk, lead, vol, faculty, visitor, visitor2].map(createUser));
  await db().transaction(async (tx) =>
    writeTeamCoordinator(tx, await readTeamCoordinator(tx, 'food', faculty.uid), faculty.uid, { uid: 'seed' }, null),
  );
  await join('food', vol.uid, 'member');
  await join('food', lead.uid, 'lead');
  await join('registration', desk.uid, 'member');
});

describe('dashboard (§10.1)', () => {
  it('is Super Admin only and counts with the documented definitions', async () => {
    await expectError(call(getDashboardStats, lead, {}), 'permission-denied');

    const a = await register(visitor, 'Asha Rao', {
      arrival: { mode: 'train', pickupRequired: true, pickupPoint: 'Rayagada station' },
    });
    await register(visitor2, 'Ravi Kumar');
    const token = await approve(admin, a.registrationId);
    await call(checkIn, desk, { token, operationId: opId('c') });

    const due = new Date(Date.now() - 3_600_000).toISOString();
    const t1 = await call(createTask, lead, {
      operationId: opId('t'),
      teamId: 'food',
      title: 'Stock water',
      priority: 'high',
      assigneeIds: [vol.uid],
      dueAt: due,
      publish: true,
    });
    await call(transitionTask, vol, { taskId: t1.taskId, action: 'start', operationId: opId('s') });
    await call(transitionTask, vol, {
      taskId: t1.taskId,
      action: 'block',
      comment: 'No supplier',
      operationId: opId('b'),
    });
    await call(createAssistanceRequest, lead, {
      operationId: opId('h'),
      kind: 'staffing',
      teamId: 'food',
      description: 'Need two more people at lunch',
    });

    const stats = await call(getDashboardStats, admin, {});
    expect(stats.registrations).toEqual({ total: 2, approved: 1, pending: 1, checkedIn: 1 });
    expect(stats.volunteers.active).toBe(1);
    expect(stats.tasks).toMatchObject({ open: 1, blocked: 1, overdue: 1, completed: 0, awaitingReview: 0 });
    expect(stats.assistance.pending).toBe(1);
    const food = stats.teams.find((t) => t.teamId === 'food');
    expect(food).toMatchObject({ members: 2, openTasks: 1, blockedTasks: 1, overdueTasks: 1, staffingRequests: 1 });
    expect(stats.teams).toHaveLength(8);
  });

  it('overdue depends on the clock: a future deadline is not overdue', async () => {
    await call(createTask, lead, {
      operationId: opId('t'),
      teamId: 'food',
      title: 'Later task',
      priority: 'medium',
      assigneeIds: [vol.uid],
      dueAt: '2026-12-19T06:00:00Z',
      publish: true,
    });
    const before = await computeDashboardStats(new Date('2026-12-18T00:00:00Z'));
    const after = await computeDashboardStats(new Date('2026-12-20T00:00:00Z'));
    expect([before.tasks.overdue, after.tasks.overdue]).toEqual([0, 1]);
  });
});

describe('exports (§10.6)', () => {
  it('only Super Admin exports; every export is recorded and audited', async () => {
    await register(visitor, 'Asha Rao');
    await expectError(call(exportReport, desk, { type: 'registrations' }), 'permission-denied');
    const res = await call(exportReport, admin, { type: 'registrations' });
    expect(res).toMatchObject({ mimeType: 'text/csv', rowCount: 1, truncated: false });
    expect(res.fileName).toMatch(/^isf-jathara-registrations-\d{8}-\d{4}\.csv$/);
    expect(await row('export_jobs', { id: res.jobId })).toMatchObject({
      type: 'registrations',
      requestedBy: admin.uid,
      rowCount: 1,
    });
    expect(await auditEntries('report.exported', res.jobId)).toHaveLength(1);
  });

  it('registration and check-in exports are data-minimised (no e-mail or phone)', async () => {
    const a = await register(visitor, 'Asha Rao');
    const token = await approve(admin, a.registrationId);
    await call(checkIn, desk, { token, operationId: opId('c') });
    for (const type of ['registrations', 'checkins'] as const) {
      const { csv } = await call(exportReport, admin, { type });
      expect(csv).toContain('Asha Rao');
      expect(csv).not.toMatch(/@|9876543210/);
    }
    const { csv } = await call(exportReport, admin, { type: 'checkins' });
    expect(csv).toContain('Desk One');
    expect(csv).toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} IST/);
  });

  it('restricted exports need a reason, which is audited', async () => {
    const a = await register(visitor, 'Asha Rao', {
      arrival: { mode: 'train', pickupRequired: true, pickupPoint: 'Rayagada station' },
    });
    await approve(admin, a.registrationId);
    await register(visitor2, 'Not Approved Yet');
    await expectError(call(exportReport, admin, { type: 'travel' }), 'invalid-argument', /reason/);

    const res = await call(exportReport, admin, { type: 'travel', reason: 'Pickup roster for transport team' });
    expect(res.rowCount).toBe(1);
    expect(res.csv).toContain('Rayagada station');
    expect(res.csv).not.toContain('Not Approved Yet');
    const [entry] = await auditEntries('report.exported', res.jobId);
    expect(entry?.details).toMatchObject({
      type: 'travel',
      restricted: true,
      reason: 'Pickup roster for transport team',
    });
  });

  it('the assistance report leaves out requester names', async () => {
    await call(createAssistanceRequest, visitor, { operationId: opId('h'), description: 'Lost my bag near hall' });
    const { csv } = await call(exportReport, admin, { type: 'assistance', reason: 'Incident review' });
    expect(csv).toContain('Lost my bag near hall');
    expect(csv).toContain('Visitor');
    expect(csv).not.toContain(visitor.uid);
  });

  it('roster, tasks, attendance and category summary build', async () => {
    await register(visitor, 'Asha Rao');
    const roster = await call(exportReport, admin, { type: 'volunteer_roster' });
    expect(roster.csv).toContain('Volunteer One');
    expect(roster.csv).toContain('Food & Facilities');
    expect(roster.csv).not.toContain(visitor.uid);
    const summary = await call(exportReport, admin, { type: 'category_summary' });
    expect(summary.csv.split('\r\n')[1]).toMatch(/^Delegate,0/);
    expect(summary.csv).toMatch(/Student,1,1/);
    for (const type of ['tasks', 'attendance'] as const) {
      expect((await call(exportReport, admin, { type })).rowCount).toBe(0);
    }
  });

  it('desk search stays minimised regardless of exports', async () => {
    await register(visitor, 'Asha Rao');
    const res = await call(searchRegistrations, desk, { query: 'Asha' });
    expect(JSON.stringify(res)).not.toMatch(/@|9876543210/);
  });
});
