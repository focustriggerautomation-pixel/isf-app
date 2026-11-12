import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/core/db';
import { hashToken } from '../src/registrations/codes';
import {
  changeRegistrationStatus,
  createRegistration,
  importRegistrationsCsv,
  linkRegistration,
  updateMyRegistration,
} from '../src/registrations';
import { createImportGuard, handleImportRequest } from '../src/registrations/importApi';
import {
  auditEntries,
  call,
  count,
  createUser,
  expectError,
  opId,
  outbox,
  row,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const visitor2: TestUser = { uid: uid('visitor-2'), role: 'visitor' };
const volunteer: TestUser = { uid: uid('volunteer-1'), role: 'volunteer', scope: { memberTeamIds: ['food'] } };

type Reg = Record<string, unknown>;
const reg = (id: string) => row<Reg>('registrations', { id });

const register = (user: TestUser, operationId = opId('reg'), extra: Record<string, unknown> = {}) =>
  call(createRegistration, user, {
    operationId,
    fullName: 'Asha Rao',
    category: 'student',
    organisation: 'GIET',
    phone: '+919876543210',
    ...extra,
  });

beforeEach(async () => {
  await seedTeams();
  await Promise.all([createUser(admin), createUser(visitor), createUser(visitor2), createUser(volunteer)]);
});

describe('createRegistration', () => {
  it('creates one canonical record with contact, history and audit', async () => {
    const res = await register(visitor);
    expect(res).toMatchObject({ status: 'submitted', existing: false });
    expect(res.referenceCode).toMatch(/^ISF26-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(await reg(res.registrationId)).toMatchObject({
      sourceSystem: 'mobile',
      sourceRecordId: visitor.uid,
      ownerUid: visitor.uid,
      checkInStatus: 'not_checked_in',
      statusSource: 'app',
    });
    const contact = await row('registration_contacts', { registrationId: res.registrationId });
    expect(contact).toMatchObject({ emailLower: 'visitor-1@test.local', phone: '+919876543210' });
    expect(await count('registration_history', { registrationId: res.registrationId })).toBe(1);
    expect((await auditEntries('registration.created', res.registrationId)).length).toBe(1);
  });

  it('a retried submission (same operationId) does not create a duplicate (§13.5, §17.2)', async () => {
    const operationId = opId('retry');
    const first = await register(visitor, operationId);
    const second = await register(visitor, operationId);
    expect(second.registrationId).toBe(first.registrationId);
    expect(await count('registrations')).toBe(1);
  });

  it('a second registration attempt returns the existing record', async () => {
    const first = await register(visitor);
    const again = await register(visitor, opId('second'), { fullName: 'Someone Else' });
    expect(again).toMatchObject({ registrationId: first.registrationId, existing: true });
    expect(await count('registrations')).toBe(1);
  });

  it('concurrent first submissions still produce one registration', async () => {
    await Promise.allSettled([
      register(visitor, opId('a')),
      register(visitor, opId('b')),
      register(visitor, opId('c')),
    ]);
    expect(await count('registrations')).toBe(1);
  });

  it('does not create a duplicate when a website registration already uses the e-mail', async () => {
    await call(importRegistrationsCsv, admin, {
      operationId: opId('csv'),
      sourceSystem: 'website',
      csv: 'sourceRecordId,fullName,email\nweb-9,Asha Rao,visitor-1@test.local\n',
    });
    await expectError(register(visitor), 'failed-precondition', /Link it/);
    expect(await count('registrations')).toBe(1);
  });

  it('staff cannot register as visitors', async () => {
    await expectError(register(volunteer), 'permission-denied');
  });

  it('keeps a draft until the visitor submits', async () => {
    const res = await register(visitor, opId('d'), { submit: false });
    expect(res.status).toBe('draft');
    const updated = await call(updateMyRegistration, visitor, { registrationId: res.registrationId, submit: true });
    expect(updated.status).toBe('submitted');
  });
});

describe('changeRegistrationStatus (§8.1)', () => {
  it('Super Admin approves, which issues an opaque QR pass but does not check in', async () => {
    const { registrationId } = await register(visitor);
    const res = await call(changeRegistrationStatus, admin, { registrationId, toStatus: 'approved' });
    expect(res).toMatchObject({ status: 'approved', passIssued: true });
    const pass = await row<{ token: string; tokenHash: string; active: boolean }>('registration_passes', {
      registrationId,
    });
    expect(pass?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pass?.tokenHash).toBe(await hashToken(pass!.token));
    expect(pass?.active).toBe(true);
    expect((await reg(registrationId))?.checkInStatus).toBe('not_checked_in');
    expect((await outbox('registration_status')).length).toBe(1);
    expect(await count('registration_history', { registrationId })).toBe(2);
  });

  it('visitors cannot approve themselves', async () => {
    const { registrationId } = await register(visitor);
    await expectError(
      call(changeRegistrationStatus, visitor, { registrationId, toStatus: 'approved' }),
      'permission-denied',
    );
  });

  it("other users' registrations look like they do not exist (guessed IDs)", async () => {
    const { registrationId } = await register(visitor);
    await expectError(call(changeRegistrationStatus, visitor2, { registrationId, toStatus: 'cancelled' }), 'not-found');
    await expectError(call(updateMyRegistration, visitor2, { registrationId, organisation: 'Hacked' }), 'not-found');
  });

  it('rejects invalid transitions and missing reasons', async () => {
    const { registrationId } = await register(visitor);
    await expectError(
      call(changeRegistrationStatus, admin, { registrationId, toStatus: 'rejected' }),
      'invalid-argument',
    );
    await call(changeRegistrationStatus, admin, { registrationId, toStatus: 'rejected', reason: 'Duplicate entry' });
    await expectError(
      call(changeRegistrationStatus, admin, { registrationId, toStatus: 'approved' }),
      'failed-precondition',
    );
  });

  it('detects concurrent edits with expectedVersion', async () => {
    const { registrationId } = await register(visitor);
    await call(changeRegistrationStatus, admin, { registrationId, toStatus: 'under_review', expectedVersion: 1 });
    await expectError(
      call(changeRegistrationStatus, admin, { registrationId, toStatus: 'approved', expectedVersion: 1 }),
      'failed-precondition',
      /changed since/,
    );
  });

  it('lets the owner cancel their own registration', async () => {
    const { registrationId } = await register(visitor);
    const res = await call(changeRegistrationStatus, visitor, { registrationId, toStatus: 'cancelled' });
    expect(res.status).toBe('cancelled');
  });
});

describe('imports and linking (§7)', () => {
  const csv = [
    'Registration ID,Full Name,Email,Phone,Organisation,Category,Status,updated_at',
    'web-1,Ravi Kumar,visitor-2@test.local,+919800000001,GIET,Student,Registered,2026-11-01T10:00:00Z',
    'web-2,Meera Das,meera@test.local,,Acme,Investor,Approved,2026-11-01T10:00:00Z',
    'web-3,,bad@test.local,,,,,',
  ].join('\n');

  it('creates, rejects invalid rows and records the job; re-import is idempotent', async () => {
    const first = await call(importRegistrationsCsv, admin, { operationId: opId('c1'), sourceSystem: 'website', csv });
    expect(first.totals).toMatchObject({ received: 3, created: 2, rejected: 1 });
    expect(first.results[2]).toMatchObject({ row: 4, outcome: 'rejected' });
    const job = await row('integration_jobs', { id: first.jobId });
    expect(job).toMatchObject({ status: 'completed_with_errors', channel: 'csv' });
    expect((await outbox('integration_failed')).length).toBe(1);

    const second = await call(importRegistrationsCsv, admin, { operationId: opId('c2'), sourceSystem: 'website', csv });
    expect(second.totals).toMatchObject({ created: 0, unchanged: 2, rejected: 1 });
    expect(await count('registrations')).toBe(2);
  });

  it('maps statuses and categories explicitly; approved imports get a pass', async () => {
    const res = await call(importRegistrationsCsv, admin, { operationId: opId('c3'), sourceSystem: 'website', csv });
    const [ravi, meera] = res.results;
    const r = await reg(ravi!.registrationId!);
    const m = await reg(meera!.registrationId!);
    expect(r).toMatchObject({ status: 'submitted', category: 'student', statusSource: 'source' });
    expect(m).toMatchObject({ status: 'approved', category: 'investor' });
    expect(await count('registration_passes', { registrationId: meera!.registrationId })).toBe(1);
  });

  it('ignores out-of-order (older) updates and applies newer ones', async () => {
    await call(importRegistrationsCsv, admin, { operationId: opId('o1'), sourceSystem: 'website', csv });
    const older = 'sourceRecordId,fullName,updated_at\nweb-1,Old Name,2026-10-01T00:00:00Z\n';
    const newer = 'sourceRecordId,fullName,updated_at\nweb-1,Ravi K.,2026-11-05T00:00:00Z\n';
    const a = await call(importRegistrationsCsv, admin, {
      operationId: opId('o2'),
      sourceSystem: 'website',
      csv: older,
    });
    expect(a.results[0]?.outcome).toBe('stale');
    const b = await call(importRegistrationsCsv, admin, {
      operationId: opId('o3'),
      sourceSystem: 'website',
      csv: newer,
    });
    expect(b.results[0]?.outcome).toBe('updated');
    expect((await reg(b.results[0]!.registrationId!))?.fullName).toBe('Ravi K.');
  });

  it('never overwrites a decision made in the app; flags the conflict instead', async () => {
    const res = await call(importRegistrationsCsv, admin, { operationId: opId('p1'), sourceSystem: 'website', csv });
    const id = res.results[0]!.registrationId!;
    await call(changeRegistrationStatus, admin, { registrationId: id, toStatus: 'approved' });
    const cancel = 'sourceRecordId,fullName,status,updated_at\nweb-1,Ravi Kumar,Cancelled,2026-11-06T00:00:00Z\n';
    await call(importRegistrationsCsv, admin, { operationId: opId('p2'), sourceSystem: 'website', csv: cancel });
    expect(await reg(id)).toMatchObject({ status: 'approved', syncStatus: 'conflict' });
  });

  it('only Super Admin imports', async () => {
    await expectError(
      call(importRegistrationsCsv, volunteer, { operationId: opId('x'), sourceSystem: 'website', csv }),
      'permission-denied',
    );
  });

  it('links a website registration with reference code + verified matching e-mail, never by name', async () => {
    const res = await call(importRegistrationsCsv, admin, { operationId: opId('l1'), sourceSystem: 'website', csv });
    const id = res.results[0]!.registrationId!;
    const code = String((await reg(id))?.referenceCode);

    await expectError(call(linkRegistration, visitor, { referenceCode: code }), 'not-found'); // different e-mail
    const setVerified = (verified: boolean) =>
      db().query(`update auth.users set email_confirmed_at = $2::timestamptz where id = $1::uuid`, [
        visitor2.uid,
        verified ? new Date().toISOString() : null,
      ]);
    await setVerified(false);
    await expectError(call(linkRegistration, visitor2, { referenceCode: code }), 'failed-precondition');
    await setVerified(true);
    const linked = await call(linkRegistration, visitor2, { referenceCode: code });
    expect(linked.registrationId).toBe(id);
    expect((await reg(id))?.ownerUid).toBe(visitor2.uid);
    // Now resolved to the canonical record: creating again returns it.
    const again = await register(visitor2);
    expect(again).toMatchObject({ registrationId: id, existing: true });
  });

  it('imports a Google Form export for review, then the registrant claims it by verified e-mail alone', async () => {
    const form =
      'Timestamp,Email Address,Full Name,Phone Number,College / Organisation,Registering as\n' +
      '11/10/2026 10:15:32,Visitor-2@Test.local,Meera Kapoor,+91 98765-43210,Kapoor Family Office,Investor\n';
    const res = await call(importRegistrationsCsv, admin, {
      operationId: opId('g1'),
      sourceSystem: 'csv_import',
      csv: form,
    });
    expect(res.totals).toMatchObject({ received: 1, created: 1, rejected: 0 });
    const id = res.results[0]!.registrationId!;
    // Staff review it in the app: nothing is approved (and no pass issued) by the import.
    expect(await reg(id)).toMatchObject({
      sourceRecordId: 'form:visitor-2@test.local',
      fullName: 'Meera Kapoor',
      category: 'investor',
      status: 'submitted',
      ownerUid: null,
    });
    expect(await count('registration_passes')).toBe(0);

    // Re-importing the same responses updates the person instead of adding them twice.
    await call(importRegistrationsCsv, admin, { operationId: opId('g2'), sourceSystem: 'csv_import', csv: form });
    expect(await count('registrations')).toBe(1);

    // Someone else's account finds nothing; an unverified account is told to verify first.
    await expectError(call(linkRegistration, visitor, {}), 'not-found');
    const setVerified = (verified: boolean) =>
      db().query(`update auth.users set email_confirmed_at = $2::timestamptz where id = $1::uuid`, [
        visitor2.uid,
        verified ? new Date().toISOString() : null,
      ]);
    await setVerified(false);
    await expectError(call(linkRegistration, visitor2, {}), 'failed-precondition');
    await setVerified(true);

    const linked = await call(linkRegistration, visitor2, {});
    expect(linked.registrationId).toBe(id);
    expect((await reg(id))?.ownerUid).toBe(visitor2.uid);
    // Asking again is harmless: it returns the registration already claimed.
    expect((await call(linkRegistration, visitor2, {})).registrationId).toBe(id);
    expect(await auditEntries('registration.linked')).toHaveLength(1);

    // Approval then issues the pass the registrant sees.
    await call(changeRegistrationStatus, admin, { registrationId: id, toStatus: 'approved' });
    expect(await count('registration_passes')).toBe(1);
  });

  it('will not guess between two unclaimed registrations with the same e-mail', async () => {
    const csv =
      'sourceRecordId,fullName,email\nweb-1,Asha Rao,visitor-1@test.local\nweb-2,Asha R.,visitor-1@test.local\n';
    const res = await call(importRegistrationsCsv, admin, { operationId: opId('d1'), sourceSystem: 'website', csv });
    await expectError(call(linkRegistration, visitor, {}), 'failed-precondition', /more than one/i);
    for (const r of res.results) expect((await reg(r.registrationId!))?.ownerUid).toBeNull();
  });
});

describe('registration import API (future website integration)', () => {
  const KEY = 'test-import-key-0123456789';
  const req = (method: string, headers: Record<string, string>, body: unknown) =>
    new Request('https://example.test/functions/v1/import-api', {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : JSON.stringify(body),
    });
  const body = {
    sourceSystem: 'website',
    records: [{ sourceRecordId: 'api-1', fullName: 'Kiran Patel', status: 'Registered' }],
  };

  it('rejects missing or wrong API keys and audits the denial', async () => {
    const guard = createImportGuard();
    const res = await handleImportRequest(req('POST', { 'x-api-key': 'wrong' }, body), KEY, guard);
    expect(res.status).toBe(401);
    expect((await handleImportRequest(req('POST', {}, body), KEY, guard)).status).toBe(401);
    expect((await auditEntries('registration.import')).some((e) => e.result === 'denied')).toBe(true);
  });

  it('rate-limits wrong keys per client and batches their audit records', async () => {
    let now = 1_000_000;
    const guard = createImportGuard(() => now);
    const denied = async () => (await auditEntries('registration.import')).filter((e) => e.result === 'denied').length;
    const before = await denied();
    const from = (ip: string, key = 'wrong') => req('POST', { 'x-api-key': key, 'x-forwarded-for': ip }, body);

    for (let i = 0; i < 10; i++) expect((await handleImportRequest(from('203.0.113.7'), KEY, guard)).status).toBe(401);
    const blocked = await handleImportRequest(from('203.0.113.7'), KEY, guard);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // Even the right key waits out the block; other clients are unaffected.
    expect((await handleImportRequest(from('203.0.113.7', KEY), KEY, guard)).status).toBe(429);
    expect((await handleImportRequest(from('198.51.100.2'), KEY, guard)).status).toBe(401);
    // Eleven denials in one minute produced a single audit record.
    expect((await denied()) - before).toBe(1);

    now += 61_000;
    expect((await handleImportRequest(from('203.0.113.7'), KEY, guard)).status).toBe(401);
    expect((await denied()) - before).toBe(2);
  });

  it('accepts only POST', async () => {
    const res = await handleImportRequest(req('GET', { 'x-api-key': KEY }, null), KEY);
    expect(res.status).toBe(405);
  });

  it('imports with a valid key and replays by Idempotency-Key', async () => {
    const r1 = await handleImportRequest(req('POST', { 'x-api-key': KEY, 'idempotency-key': 'batch-1' }, body), KEY);
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as { jobId: string };
    const r2 = await handleImportRequest(req('POST', { 'x-api-key': KEY, 'idempotency-key': 'batch-1' }, body), KEY);
    const b2 = (await r2.json()) as { jobId: string; replayed: boolean };
    expect(b2.replayed).toBe(true);
    expect(b2.jobId).toBe(b1.jobId);
    expect(await count('registrations')).toBe(1);
  });

  it('validates the payload', async () => {
    const res = await handleImportRequest(
      req('POST', { 'x-api-key': KEY }, { sourceSystem: 'website', records: [] }),
      KEY,
    );
    expect(res.status).toBe(400);
  });
});
