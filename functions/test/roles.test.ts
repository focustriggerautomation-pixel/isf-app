import { describe, expect, it, beforeEach } from 'vitest';
import { db } from '../src/core/db';
import { inviteUser, setAccountStatus, setUserRole, updateMyProfile } from '../src/roles';
import { createTask } from '../src/tasks';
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
const lead: TestUser = { uid: uid('lead-1'), role: 'lead', scope: { leadTeamIds: ['food'] } };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };

const profile = (id: string) => row<Record<string, unknown>>('profiles', { id });

beforeEach(async () => {
  await seedTeams();
  await Promise.all([createUser(admin), createUser(lead), createUser(visitor)]);
});

describe('setUserRole (§10.2, §17.1 "Super Admin assigns roles through the authorised workflow")', () => {
  it('updates the profile and staff directory, audits and notifies', async () => {
    const res = await call(setUserRole, admin, {
      uid: visitor.uid,
      role: 'desk',
      caps: ['approveHelpdeskContent'],
      reason: 'Registration desk shift',
    });
    expect(res).toEqual({ uid: visitor.uid, role: 'desk' });
    expect(await profile(visitor.uid)).toMatchObject({ role: 'desk', caps: ['approveHelpdeskContent'] });
    expect(await row('staff_directory', { userId: visitor.uid })).toMatchObject({ role: 'desk', listed: true });

    const [entry] = await auditEntries('user.role_change', visitor.uid);
    expect(entry).toMatchObject({
      actorUid: admin.uid,
      result: 'success',
      details: { fromRole: 'visitor', toRole: 'desk' },
    });
    expect((await outbox('security_change')).length).toBe(1);
  });

  it('rejects non-admin callers and records the denial', async () => {
    await expectError(
      call(setUserRole, lead, { uid: visitor.uid, role: 'super_admin', caps: [], reason: 'please' }),
      'permission-denied',
    );
    const denied = await auditEntries('user.role_change', visitor.uid);
    expect(denied).toHaveLength(1);
    expect(denied[0]?.result).toBe('denied');
    expect((await profile(visitor.uid))?.role).toBe('visitor');
  });

  it('rejects self-elevation by a visitor', async () => {
    await expectError(
      call(setUserRole, visitor, { uid: visitor.uid, role: 'super_admin', caps: [], reason: 'make me admin' }),
      'permission-denied',
    );
  });

  it('stops admins from changing their own role', async () => {
    await expectError(
      call(setUserRole, admin, { uid: admin.uid, role: 'visitor', caps: [], reason: 'oops' }),
      'failed-precondition',
    );
  });

  it('validates capabilities against the role', async () => {
    await expectError(
      call(setUserRole, admin, { uid: visitor.uid, role: 'volunteer', caps: ['approveTasks'], reason: 'nope' }),
      'invalid-argument',
    );
  });

  it('rejects unauthenticated calls', async () => {
    await expectError(
      call(setUserRole, null, { uid: visitor.uid, role: 'desk', caps: [], reason: 'x' }),
      'unauthenticated',
    );
  });
});

describe('caller verification', () => {
  it('a role change applies to the very next call (roles are read live, not from a token)', async () => {
    await call(setUserRole, admin, { uid: lead.uid, role: 'volunteer', caps: [], reason: 'Moved to volunteer' });
    await expectError(
      call(createTask, lead, {
        operationId: opId('t'),
        teamId: 'food',
        title: 'Stock water',
        priority: 'medium',
        assigneeIds: [],
      }),
      'permission-denied',
    );
  });

  it('rejects suspended accounts and blocks their sign-in', async () => {
    await call(setAccountStatus, admin, { uid: lead.uid, status: 'suspended', reason: 'Left the team' });
    await expectError(
      call(updateMyProfile, lead, { operationId: opId('p'), phone: '+919876543210' }),
      'permission-denied',
    );
    const [auth] = await db().query<{ banned_until: Date | null }>(
      `select banned_until from auth.users where id = $1::uuid`,
      [lead.uid],
    );
    expect(auth?.banned_until).not.toBeNull();
    expect((await auditEntries('user.suspended', lead.uid)).length).toBe(1);
  });

  it('an account without a profile is treated as a visitor', async () => {
    await expectError(
      call(setUserRole, { uid: uid('ghost') }, { uid: visitor.uid, role: 'desk', caps: [], reason: 'Desk shift' }),
      'permission-denied',
    );
  });

  it('a malformed user id is unauthenticated', async () => {
    await expectError(call(updateMyProfile, { uid: 'not-a-uuid' }, { operationId: opId('g') }), 'unauthenticated');
  });
});

describe('inviteUser', () => {
  it('creates an account with a role and team membership', async () => {
    const res = await call(inviteUser, admin, {
      email: 'new.volunteer@test.local',
      displayName: 'New Volunteer',
      role: 'volunteer',
      caps: [],
      teamIds: ['food'],
    });
    expect(res.created).toBe(true);
    expect(await profile(res.uid)).toMatchObject({
      role: 'volunteer',
      displayName: 'New Volunteer',
      memberTeamIds: ['food'],
    });
    expect((await row<{ memberUserIds: string[] }>('teams', { id: 'food' }))?.memberUserIds).toContain(res.uid);
    expect(await rows('team_memberships', { userId: res.uid })).toMatchObject([{ teamId: 'food', status: 'active' }]);
    expect((await auditEntries('user.invited', res.uid)).length).toBe(1);
  });

  it('is limited to Super Admin', async () => {
    await expectError(
      call(inviteUser, lead, { email: 'x@test.local', displayName: 'X Y', role: 'volunteer', caps: [], teamIds: [] }),
      'permission-denied',
    );
  });

  it('refuses team leadership roles for non-member roles', async () => {
    await expectError(
      call(inviteUser, admin, {
        email: 'fac@test.local',
        displayName: 'Fac Ulty',
        role: 'faculty',
        caps: [],
        teamIds: ['food'],
      }),
      'failed-precondition',
    );
  });
});

describe('updateMyProfile', () => {
  it('updates only permitted fields and is idempotent per operationId', async () => {
    const operationId = opId('profile');
    const payload = { operationId, phone: '+919876543210', preferences: { shareContactWithVisitors: true } };
    const first = await call(updateMyProfile, lead, payload);
    const second = await call(updateMyProfile, lead, { ...payload, phone: '+910000000000' });
    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: true });
    const p = await profile(lead.uid);
    expect(p?.phone).toBe('+919876543210'); // the replay did not write again
    expect(p?.role).toBe('lead');
  });

  it('ignores attempts to smuggle a role in the payload', async () => {
    await call(updateMyProfile, visitor, { operationId: opId('x'), displayName: 'Asha', role: 'super_admin' });
    expect(await profile(visitor.uid)).toMatchObject({ displayName: 'Asha', role: 'visitor' });
  });
});

describe('sign-up trigger', () => {
  it('creates a visitor profile for self-registered accounts', async () => {
    const id = uid('self-1');
    await db().query(
      `insert into auth.users (id, email, raw_user_meta_data) values ($1::uuid, 'self@test.local', '{"display_name":"Self Signup"}')`,
      [id],
    );
    expect(await profile(id)).toMatchObject({
      role: 'visitor',
      accountStatus: 'active',
      email: 'self@test.local',
      displayName: 'Self Signup',
    });
    expect(await row('staff_directory', { userId: id })).toMatchObject({ listed: false });
  });

  it('ignores any role a client puts in its sign-up metadata', async () => {
    const id = uid('sneaky');
    await db().query(
      `insert into auth.users (id, email, raw_user_meta_data) values ($1::uuid, 'sneaky@test.local', '{"role":"super_admin"}')`,
      [id],
    );
    expect((await profile(id))?.role).toBe('visitor');
  });
});
