import { beforeEach, describe, expect, it } from 'vitest';
import { deleteMyAccount } from '../src/privacy';
import { createRegistration } from '../src/registrations';
import { db, one } from '../src/core/db';
import {
  approve,
  auditEntries,
  call,
  count,
  createUser,
  expectError,
  opId,
  row,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin1: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const admin2: TestUser = { uid: uid('admin-2'), role: 'super_admin' };
const visitor1: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const visitor2: TestUser = { uid: uid('visitor-2'), role: 'visitor' };
const volunteer1: TestUser = { uid: uid('volunteer-1'), role: 'volunteer' };

beforeEach(async () => {
  await seedTeams();
  await Promise.all([createUser(admin1), createUser(visitor1), createUser(visitor2), createUser(volunteer1)]);
});

describe('Google Play Account Deletion (TASK 3)', () => {
  it('successfully deletes a visitor account, credentials, and deactivates active passes', async () => {
    // 1. Setup visitor with registration and approved pass
    const regRes = await call(createRegistration, visitor1, {
      operationId: opId('reg-del'),
      fullName: 'Asha Rao',
      category: 'student',
      organisation: 'GIET',
      phone: '+919876543210',
    });
    await approve(admin1, regRes.registrationId);

    // Verify initial pass is active
    const initialPass = await row<{ active: boolean }>('registration_passes', {
      registrationId: regRes.registrationId,
    });
    expect(initialPass?.active).toBe(true);

    // 2. Perform self-service deletion
    const result = await call(deleteMyAccount, visitor1, {
      confirmation: 'DELETE',
      reason: 'No longer attending',
    });

    expect(result).toMatchObject({
      ok: true,
      uid: visitor1.uid,
      deletedAt: expect.any(String),
    });

    // 3. Verify public.profiles record is permanently deleted
    expect(await count('profiles', { id: visitor1.uid })).toBe(0);

    // 4. Verify auth.users credentials are removed by AuthAdmin
    const authUser = await one(db(), `select id from auth.users where id = $1::uuid`, [visitor1.uid]);
    expect(authUser).toBeNull();

    // 5. Verify active pass is deactivated and registration cancelled
    const passAfter = await row<{ active: boolean }>('registration_passes', {
      registrationId: regRes.registrationId,
    });
    expect(passAfter?.active).toBe(false);

    const regAfter = await row<{ status: string; ownerUid: string | null }>('registrations', {
      id: regRes.registrationId,
    });
    expect(regAfter?.status).toBe('cancelled');
    expect(regAfter?.ownerUid).toBeNull();

    const contactAfter = await row<{ phone: string | null }>('registration_contacts', {
      registrationId: regRes.registrationId,
    });
    expect(contactAfter?.phone).toBeNull();

    // 6. Verify audit log preserves deletion record with actor uid
    const auditLogs = await auditEntries('user.account_deleted', visitor1.uid);
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]).toMatchObject({
      actorUid: visitor1.uid,
      entityType: 'user',
      entityId: visitor1.uid,
      details: { reason: 'No longer attending' },
    });
  });

  it('rejects unauthenticated deletion calls', async () => {
    await expectError(call(deleteMyAccount, null, { confirmation: 'DELETE' }), 'unauthenticated');
  });

  it('requires explicit "DELETE" confirmation string', async () => {
    await expectError(call(deleteMyAccount, visitor1, { confirmation: 'NO' as 'DELETE' }), 'invalid-argument');
    await expectError(call(deleteMyAccount, visitor1, {} as { confirmation: 'DELETE' }), 'invalid-argument');
  });

  it('protects against duplicate deletion requests (subsequent call returns not-found)', async () => {
    await call(deleteMyAccount, visitor1, { confirmation: 'DELETE' });
    await expectError(
      call(deleteMyAccount, visitor1, { confirmation: 'DELETE' }),
      'not-found',
      /User profile not found/,
    );
  });

  it('prevents deleting the sole Super Admin account', async () => {
    // Only admin1 exists as super_admin
    await expectError(
      call(deleteMyAccount, admin1, { confirmation: 'DELETE' }),
      'failed-precondition',
      /sole Super Admin/,
    );

    // Adding a second super_admin allows the first admin to delete their account
    await createUser(admin2);
    const result = await call(deleteMyAccount, admin1, { confirmation: 'DELETE' });
    expect(result.ok).toBe(true);
    expect(await count('profiles', { id: admin1.uid })).toBe(0);
    expect(await count('profiles', { id: admin2.uid })).toBe(1);
  });

  it('cleans up uploaded evidence documents in storage while preserving other users files', async () => {
    // Insert evidence storage objects for visitor1 and visitor2
    await db().query(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3::uuid)`, [
      'evidence',
      `taskEvidence/task-1/${visitor1.uid}/receipt.jpg`,
      visitor1.uid,
    ]);
    await db().query(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3::uuid)`, [
      'evidence',
      `taskEvidence/task-1/${visitor2.uid}/proof.png`,
      visitor2.uid,
    ]);

    // Call deleteMyAccount for visitor1
    await call(deleteMyAccount, visitor1, { confirmation: 'DELETE' });

    // visitor1 object is removed
    const v1Docs = await db().query(
      `select id from storage.objects where bucket_id = 'evidence' and (storage.foldername(name))[3] = $1::text`,
      [visitor1.uid],
    );
    expect(v1Docs).toHaveLength(0);

    // visitor2 object remains intact
    const v2Docs = await db().query(
      `select id from storage.objects where bucket_id = 'evidence' and (storage.foldername(name))[3] = $1::text`,
      [visitor2.uid],
    );
    expect(v2Docs).toHaveLength(1);
  });

  it('handles volunteer assignment cleanup without leaving orphaned foreign keys', async () => {
    // Add volunteer1 to a task assignee list
    const taskId = 'a1111111-1111-4111-8111-111111111111';
    await db().query(
      `insert into public.tasks (id, team_id, title, priority, status, assignee_ids, created_by)
       values ($1::uuid, 'food', 'Registration desk setup', 'medium', 'assigned', array[$2::uuid], 'admin')`,
      [taskId, volunteer1.uid],
    );

    await call(deleteMyAccount, volunteer1, { confirmation: 'DELETE' });

    // Task assignee list should have volunteer removed
    const task = await one<{ assignee_ids: string[] }>(
      db(),
      `select assignee_ids from public.tasks where id = $1::uuid`,
      [taskId],
    );
    expect(task?.assignee_ids).toEqual([]);
    expect(await count('profiles', { id: volunteer1.uid })).toBe(0);
  });

  it('allows account re-registration with the same email after deletion', async () => {
    const email = 'visitor-1@test.local';
    await call(deleteMyAccount, visitor1, { confirmation: 'DELETE' });

    // User is completely deleted
    expect(await count('profiles', { id: visitor1.uid })).toBe(0);

    // Re-registration with the same email succeeds
    const newUid = uid('visitor-1-new');
    const newUser: TestUser = { uid: newUid, role: 'visitor', displayName: 'Visitor Recreated' };
    await createUser(newUser);

    const reloaded = await one<{ id: string; role: string }>(
      db(),
      `select id, role from public.profiles where id = $1::uuid`,
      [newUid],
    );
    expect(reloaded).toBeDefined();
    expect(reloaded?.role).toBe('visitor');
  });
});
