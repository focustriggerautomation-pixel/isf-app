import { beforeEach, describe, expect, it } from 'vitest';
import { createAssistanceRequest, updateAssistanceRequest } from '../src/assignments';
import { db } from '../src/core/db';
import { readTeamCoordinator, writeTeamCoordinator } from '../src/core/coordinators';
import { readMembership, writeMembership } from '../src/core/membership';
import { changeRegistrationStatus, importRegistrationsCsv } from '../src/registrations';
import { setAccountStatus, setUserRole } from '../src/roles';
import { createTask } from '../src/tasks';
import { scanOverdueTasks } from '../src/tasks/scheduled';
import { call, createUser, opId, outbox, row, seedTeams, uid, type TestUser } from './helpers';

/** Management alerts (§11.3, §11.4): who hears about what. */
const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const admin2: TestUser = { uid: uid('admin-2'), role: 'super_admin' };
const suspendedAdmin: TestUser = { uid: uid('admin-3'), role: 'super_admin', status: 'suspended' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };
const vol: TestUser = { uid: uid('volunteer-1'), role: 'volunteer' };
const foodFaculty: TestUser = { uid: uid('faculty-1'), role: 'faculty' };
const mgmtFaculty: TestUser = { uid: uid('faculty-2'), role: 'faculty' };

async function join(teamId: string, userId: string, role: 'member' | 'lead') {
  await db().transaction(async (tx) =>
    writeMembership(tx, await readMembership(tx, teamId, userId, role), 'add', { uid: 'seed' }),
  );
}
async function coordinate(teamId: string, userId: string) {
  await db().transaction(async (tx) =>
    writeTeamCoordinator(tx, await readTeamCoordinator(tx, teamId, userId), userId, { uid: 'seed' }, null),
  );
}

beforeEach(async () => {
  await seedTeams();
  await Promise.all([admin, admin2, suspendedAdmin, lead, vol, foodFaculty, mgmtFaculty].map(createUser));
  await join('food', vol.uid, 'member');
  await join('food', lead.uid, 'lead');
  await coordinate('food', foodFaculty.uid);
  await coordinate('management', mgmtFaculty.uid);
});

describe('security-sensitive changes reach the other Super Admins', () => {
  it('role changes notify the person and every other active Super Admin', async () => {
    await call(setUserRole, admin, { uid: vol.uid, role: 'lead', caps: [], reason: 'Promoted to lead' });
    const [alert] = await outbox('security_change');
    expect(alert?.recipientUids).toEqual(expect.arrayContaining([vol.uid, admin2.uid]));
    expect(alert?.recipientUids).not.toContain(admin.uid);
    expect(alert?.recipientUids).not.toContain(suspendedAdmin.uid);
  });

  it('suspensions notify the other Super Admins (not the suspended person)', async () => {
    await call(setAccountStatus, admin, { uid: vol.uid, status: 'suspended', reason: 'Left the event' });
    const [alert] = await outbox('security_change');
    expect(alert?.recipientUids).toEqual([admin2.uid]);
  });
});

describe('critical escalations and staffing shortages', () => {
  it('an urgent incident alerts Super Admins along with the team', async () => {
    await call(createAssistanceRequest, vol, {
      operationId: opId('i'),
      kind: 'incident',
      priority: 'urgent',
      description: 'Power cut in the food court',
    });
    const [alert] = await outbox('escalation');
    expect(alert?.recipientUids).toEqual(expect.arrayContaining([lead.uid, foodFaculty.uid, admin.uid, admin2.uid]));
  });

  it('a normal incident stays with the team', async () => {
    await call(createAssistanceRequest, vol, {
      operationId: opId('i'),
      kind: 'incident',
      description: 'Spilled water near the stall',
    });
    const [alert] = await outbox('escalation');
    expect(alert?.recipientUids).not.toContain(admin.uid);
  });

  it('a staffing request reaches Management and the short team’s faculty coordinator', async () => {
    const res = await call(createAssistanceRequest, lead, {
      operationId: opId('s'),
      kind: 'staffing',
      description: 'Two more people needed for lunch',
    });
    expect(await row('assistance_requests', { id: res.requestId })).toMatchObject({
      teamId: 'management',
      forTeamId: 'food',
    });
    const [alert] = await outbox('assistance_update');
    expect(alert?.recipientUids).toEqual(expect.arrayContaining([mgmtFaculty.uid, foodFaculty.uid]));
    expect(alert?.recipientUids).not.toContain(lead.uid);
  });

  it('escalating an urgent request alerts Super Admins', async () => {
    const res = await call(createAssistanceRequest, vol, {
      operationId: opId('a'),
      priority: 'urgent',
      description: 'Visitor feels unwell at the gate',
    });
    await call(updateAssistanceRequest, lead, {
      requestId: res.requestId,
      action: 'escalate',
      note: 'Needs a decision',
    });
    // Two escalation alerts: the urgent request itself (team only — it is not an
    // incident) and the escalation (faculty + Super Admins). Outbox order is not defined.
    const escalations = await outbox('escalation');
    expect(escalations).toHaveLength(2);
    const withAdmins = escalations.filter((e) => e.recipientUids.includes(admin.uid));
    expect(withAdmins).toHaveLength(1);
    expect(withAdmins[0]?.recipientUids).toEqual(expect.arrayContaining([foodFaculty.uid, admin2.uid]));
  });
});

describe('registration exceptions and significant delays', () => {
  it('an import that conflicts with an app decision alerts Super Admins', async () => {
    const csv = 'sourceRecordId,fullName,status\nweb-1,Ravi Kumar,Registered\n';
    const res = await call(importRegistrationsCsv, admin, { operationId: opId('p1'), sourceSystem: 'website', csv });
    await call(changeRegistrationStatus, admin, {
      registrationId: res.results[0]!.registrationId!,
      toStatus: 'approved',
    });
    const cancel = 'sourceRecordId,fullName,status,updated_at\nweb-1,Ravi Kumar,Cancelled,2026-11-06T00:00:00Z\n';
    await call(importRegistrationsCsv, admin, { operationId: opId('p2'), sourceSystem: 'website', csv: cancel });
    const [alert] = await outbox('registration_exception');
    expect(alert?.recipientUids).toEqual(expect.arrayContaining([admin.uid, admin2.uid]));
    expect(alert?.body).not.toContain('Ravi');
  });

  it('only high-priority overdue tasks reach Super Admins', async () => {
    for (const priority of ['high', 'low'] as const) {
      await call(createTask, lead, {
        operationId: opId(priority),
        teamId: 'food',
        title: `${priority} task`,
        priority,
        assigneeIds: [vol.uid],
        dueAt: '2026-12-18T04:00:00Z',
        publish: true,
      });
    }
    expect(await scanOverdueTasks(new Date('2026-12-18T06:00:00Z'))).toBe(2);
    const alerts = await outbox('task_overdue');
    const withAdmins = alerts.filter((a) => a.recipientUids.includes(admin.uid));
    expect(alerts).toHaveLength(2);
    expect(withAdmins).toHaveLength(1);
  });
});
