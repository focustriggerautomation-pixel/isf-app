import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/core/db';
import {
  assignVolunteer,
  createAssistanceRequest,
  endAssignment,
  reassignVolunteer,
  updateAssistanceRequest,
} from '../src/assignments';
import { createRegistration } from '../src/registrations';
import { setUserRole } from '../src/roles';
import {
  approve,
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  outbox,
  count,
  row,
  rows,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const desk: TestUser = { uid: uid('desk-1'), role: 'desk', caps: ['assignVisitors'] };
const deskNoCap: TestUser = { uid: uid('desk-2'), role: 'desk' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead', scope: { leadTeamIds: ['food'], memberTeamIds: ['food'] } };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const visitor2: TestUser = { uid: uid('visitor-2'), role: 'visitor' };
const vol1: TestUser = {
  uid: uid('volunteer-1'),
  role: 'volunteer',
  scope: { memberTeamIds: ['food'] },
  phone: '+910000000001',
};
const vol2: TestUser = { uid: uid('volunteer-2'), role: 'volunteer', scope: { memberTeamIds: ['media'] } };
const faculty: TestUser = { uid: uid('faculty-1'), role: 'faculty', scope: { facultyTeamIds: ['food'] } };

let registrationId: string;

beforeEach(async () => {
  await seedTeams();
  await Promise.all([admin, desk, deskNoCap, lead, visitor, visitor2, vol1, vol2, faculty].map(createUser));
  await db().query(
    `update public.teams set faculty_coordinator_ids = array[$1::uuid], lead_user_ids = array[$2::uuid] where id = 'food'`,
    [faculty.uid, lead.uid],
  );
  const res = await call(createRegistration, visitor, {
    operationId: opId('r'),
    fullName: 'Asha Rao',
    category: 'student',
    phone: '+919999999999',
  });
  registrationId = res.registrationId;
  await approve(admin, registrationId);
});

const assignments = () =>
  rows<{ id: string; status: string } & Record<string, unknown>>('assignments', { registrationId }, 'assignedAt');
const reg = () => row('registrations', { id: registrationId });
const request = (id: string) => row('assistance_requests', { id });

describe('visitor–volunteer assignment (§6.3)', () => {
  it('authorised desk staff assign a volunteer; the visitor sees who it is', async () => {
    const res = await call(assignVolunteer, desk, { registrationId, volunteerUserId: vol1.uid });
    const [a] = await assignments();
    expect(a).toMatchObject({
      id: res.assignmentId,
      status: 'active',
      visitorUid: visitor.uid,
      volunteerName: 'volunteer-1',
      volunteerContactPhone: '+910000000001',
      volunteerTeamIds: ['food'],
      visitorContactPhone: '+919999999999',
    });
    expect(await reg()).toMatchObject({ activeVolunteerId: vol1.uid, scopeTeamIds: ['food'] });
    expect((await outbox('assignment_changed'))[0]?.recipientUids).toEqual(
      expect.arrayContaining([visitor.uid, vol1.uid]),
    );
  });

  it('any registration desk account assigns, with no extra permission (owner decision, 24 Nov 2026)', async () => {
    const res = await call(assignVolunteer, deskNoCap, { registrationId, volunteerUserId: vol1.uid });
    expect((await assignments())[0]).toMatchObject({ id: res.assignmentId, status: 'active' });
  });

  it('rejects unauthorised assignment changes (§13.5)', async () => {
    await expectError(call(assignVolunteer, lead, { registrationId, volunteerUserId: vol1.uid }), 'permission-denied');
    await expectError(call(assignVolunteer, vol1, { registrationId, volunteerUserId: vol1.uid }), 'permission-denied');
    await expectError(
      call(assignVolunteer, visitor, { registrationId, volunteerUserId: vol1.uid }),
      'permission-denied',
    );
    expect(await assignments()).toHaveLength(0);
  });

  it('requires an approved visitor and an active volunteer', async () => {
    const other = await call(createRegistration, visitor2, {
      operationId: opId('o'),
      fullName: 'Ravi',
      category: 'student',
    });
    await expectError(
      call(assignVolunteer, desk, { registrationId: other.registrationId, volunteerUserId: vol1.uid }),
      'failed-precondition',
    );
    await expectError(
      call(assignVolunteer, desk, { registrationId, volunteerUserId: visitor2.uid }),
      'failed-precondition',
    );
  });

  it('reassignment ends the previous record and keeps history (§17.1)', async () => {
    const first = await call(assignVolunteer, desk, { registrationId, volunteerUserId: vol1.uid });
    await expectError(
      call(assignVolunteer, desk, { registrationId, volunteerUserId: vol2.uid }),
      'failed-precondition',
    );
    const second = await call(reassignVolunteer, admin, {
      registrationId,
      volunteerUserId: vol2.uid,
      reason: 'Language preference',
      expectedAssignmentId: first.assignmentId,
    });
    expect(second.previousAssignmentId).toBe(first.assignmentId);
    const all = await assignments();
    expect(all).toHaveLength(2);
    expect(all.find((a) => a.id === first.assignmentId)).toMatchObject({
      status: 'ended',
      endedBy: admin.uid,
      endReason: 'Language preference',
    });
    expect(all.filter((a) => a.status === 'active')).toHaveLength(1);
    expect(await reg()).toMatchObject({
      activeAssignmentId: second.assignmentId,
      activeVolunteerId: vol2.uid,
      scopeTeamIds: ['media'],
    });
    expect((await auditEntries('assignment.reassigned', registrationId))[0]?.details).toMatchObject({
      previousAssignmentId: first.assignmentId,
    });
  });

  it('a failed reassignment leaves the previous assignment intact', async () => {
    const first = await call(assignVolunteer, desk, { registrationId, volunteerUserId: vol1.uid });
    await expectError(
      call(reassignVolunteer, admin, { registrationId, volunteerUserId: visitor2.uid, reason: 'Not a volunteer' }),
      'failed-precondition',
    );
    await expectError(
      call(reassignVolunteer, admin, {
        registrationId,
        volunteerUserId: vol2.uid,
        reason: 'Stale screen',
        expectedAssignmentId: 'old-id',
      }),
      'failed-precondition',
    );
    const all = await assignments();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: first.assignmentId, status: 'active' });
  });

  it('ending an assignment clears the registration but keeps the record', async () => {
    const { assignmentId } = await call(assignVolunteer, admin, { registrationId, volunteerUserId: vol1.uid });
    await call(endAssignment, admin, { assignmentId, reason: 'Visitor left early' });
    expect((await assignments())[0]).toMatchObject({ status: 'ended' });
    expect(await reg()).toMatchObject({ activeAssignmentId: null, activeVolunteerId: null, scopeTeamIds: [] });
  });

  it('a volunteer who loses their role cannot act on assigned visitors (§17.3)', async () => {
    await call(assignVolunteer, admin, { registrationId, volunteerUserId: vol1.uid });
    const req = await call(createAssistanceRequest, visitor, {
      operationId: opId('h'),
      description: 'Where is the hall?',
    });
    await call(setUserRole, admin, { uid: vol1.uid, role: 'visitor', caps: [], reason: 'Left volunteering' });
    // The role is read live: as a visitor now, the past assignment grants nothing.
    await expectError(
      call(updateAssistanceRequest, vol1, { requestId: req.requestId, action: 'acknowledge' }),
      'not-found',
    );
  });
});

describe('assistance requests', () => {
  it('routes a visitor request to their volunteer, who can resolve it', async () => {
    await call(assignVolunteer, admin, { registrationId, volunteerUserId: vol1.uid });
    const res = await call(createAssistanceRequest, visitor, {
      operationId: opId('a'),
      description: 'Need wheelchair access',
    });
    expect(await request(res.requestId)).toMatchObject({
      assignedVolunteerId: vol1.uid,
      teamId: 'food',
      registrationId,
      status: 'open',
    });
    await call(updateAssistanceRequest, vol1, { requestId: res.requestId, action: 'acknowledge' });
    await call(updateAssistanceRequest, vol1, {
      requestId: res.requestId,
      action: 'resolve',
      note: 'Escorted to ramp',
    });
    expect(await request(res.requestId)).toMatchObject({
      status: 'resolved',
      resolution: 'Escorted to ramp',
      resolvedBy: vol1.uid,
    });
    expect(await count('assistance_updates', { requestId: res.requestId })).toBe(3);
  });

  it('limits how many requests one person can raise, so nobody can flood staff with alerts', async () => {
    const ids = new Map<number, string>();
    const raise = (n: number) => {
      if (!ids.has(n)) ids.set(n, opId(`flood-${n}`));
      return call(createAssistanceRequest, visitor, { operationId: ids.get(n), description: `Request number ${n}` });
    };
    for (let n = 1; n <= 5; n++) await raise(n);
    await expectError(raise(6), 'failed-precondition', /too many requests/i);
    // A retried request is answered from its first result, never counted twice.
    expect((await raise(5)).status).toBe('open');
    // Another visitor is unaffected.
    await call(createAssistanceRequest, visitor2, { operationId: opId('other'), description: 'Need a charger' });
    expect(await count('assistance_requests', { requesterUid: visitor.uid })).toBe(5);

    // Ten minutes later new requests are accepted again, up to ten open at once.
    await db().query(`update public.assistance_requests set created_at = now() - interval '11 minutes'`);
    for (let n = 7; n <= 11; n++) await raise(n);
    await db().query(`update public.assistance_requests set created_at = now() - interval '11 minutes'`);
    await expectError(raise(12), 'failed-precondition', /open requests/i);
  });

  it('routes to the helpdesk when the visitor has no volunteer', async () => {
    const res = await call(createAssistanceRequest, visitor, { operationId: opId('b'), description: 'Lost my badge' });
    expect(await request(res.requestId)).toMatchObject({ assignedVolunteerId: null, teamId: 'registration' });
    await call(updateAssistanceRequest, desk, { requestId: res.requestId, action: 'start' });
  });

  it('unrelated volunteers cannot see or act on it', async () => {
    await call(assignVolunteer, admin, { registrationId, volunteerUserId: vol1.uid });
    const res = await call(createAssistanceRequest, visitor, { operationId: opId('c'), description: 'Need water' });
    await expectError(
      call(updateAssistanceRequest, vol2, { requestId: res.requestId, action: 'resolve', note: 'x' }),
      'not-found',
    );
  });

  it('escalates to the team faculty coordinator', async () => {
    await call(assignVolunteer, admin, { registrationId, volunteerUserId: vol1.uid });
    const res = await call(createAssistanceRequest, visitor, { operationId: opId('d'), description: 'Medical help' });
    await call(updateAssistanceRequest, vol1, { requestId: res.requestId, action: 'escalate', note: 'Needs a doctor' });
    expect(await request(res.requestId)).toMatchObject({ status: 'escalated', escalatedToFacultyId: faculty.uid });
    await call(updateAssistanceRequest, faculty, { requestId: res.requestId, action: 'resolve', note: 'Handled' });
  });

  it('does not repeat an escalation alert the coordinator has not read yet (bug report 4.2)', async () => {
    await call(assignVolunteer, admin, { registrationId, volunteerUserId: vol1.uid });
    const res = await call(createAssistanceRequest, visitor, { operationId: opId('e'), description: 'Water leak' });
    const unread = async () =>
      (
        await db().query<{ n: number }>(
          `select count(*)::int as n from public.inbox
           where user_id = $1::uuid and type = 'escalation' and entity_id = $2 and read_at is null`,
          [faculty.uid, res.requestId],
        )
      )[0]!.n;
    const escalate = () =>
      call(updateAssistanceRequest, vol1, { requestId: res.requestId, action: 'escalate', note: 'Needs faculty' });

    await escalate();
    expect(await unread()).toBe(1);
    // The coordinator starts on it; the volunteer escalates again, twice in quick succession.
    await call(updateAssistanceRequest, faculty, { requestId: res.requestId, action: 'start' });
    await escalate();
    await call(updateAssistanceRequest, faculty, { requestId: res.requestId, action: 'start' });
    await escalate();
    expect(await unread()).toBe(1);

    // Once read, a later escalation alerts again.
    await db().query(`update public.inbox set read_at = now() where user_id = $1::uuid and entity_id = $2`, [
      faculty.uid,
      res.requestId,
    ]);
    await call(updateAssistanceRequest, faculty, { requestId: res.requestId, action: 'start' });
    await escalate();
    expect(await unread()).toBe(1);
  });

  it('is idempotent per operationId (offline retry)', async () => {
    const operationId = opId('same');
    const a = await call(createAssistanceRequest, visitor, { operationId, description: 'Need help please' });
    const b = await call(createAssistanceRequest, visitor, { operationId, description: 'Need help please' });
    expect(b.requestId).toBe(a.requestId);
    expect(await count('assistance_requests')).toBe(1);
  });
});
