import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkIn, reverseCheckIn, searchRegistrations } from '../src/checkin';
import { createRegistration } from '../src/registrations';
import {
  approve,
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  row,
  rows,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const desk: TestUser = { uid: uid('desk-1'), role: 'desk', caps: ['assignVisitors'] };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const volunteer: TestUser = { uid: uid('volunteer-1'), role: 'volunteer', scope: { memberTeamIds: ['food'] } };

let registrationId: string;

beforeEach(async () => {
  await seedTeams();
  await Promise.all([createUser(admin), createUser(desk), createUser(visitor), createUser(volunteer)]);
  const res = await call(createRegistration, visitor, {
    operationId: opId('r'),
    fullName: 'Asha Rao',
    category: 'student',
    phone: '+91 98765 43210',
  });
  registrationId = res.registrationId;
});

const events = () => rows<{ type: string }>('checkin_events', { registrationId }, 'at');
const checkinRow = () => row<Record<string, unknown>>('checkins', { registrationId });

describe('QR check-in (§8.2, §8.3, §17.1 "desk checks in an eligible visitor")', () => {
  it('checks in an approved visitor from the opaque token', async () => {
    const token = await approve(admin, registrationId);
    const res = await call(checkIn, desk, { token, operationId: opId('c') });
    expect(res.outcome).toBe('checked_in');
    expect(res.registration).toMatchObject({ fullName: 'Asha Rao', checkInStatus: 'checked_in', phoneLast4: '3210' });
    expect(res.registration).not.toHaveProperty('email');
    expect((await row('registrations', { id: registrationId }))?.checkInStatus).toBe('checked_in');
    expect((await auditEntries('checkin.created', registrationId)).length).toBe(1);
  });

  it('a duplicate scan returns the existing check-in instead of creating a new one (§17.3)', async () => {
    const token = await approve(admin, registrationId);
    const first = await call(checkIn, desk, { token, operationId: opId('1') });
    const second = await call(checkIn, desk, { token, operationId: opId('2') });
    expect(second.outcome).toBe('already_checked_in');
    expect(second.checkedInAt).toBe(first.checkedInAt);
    expect((await checkinRow())?.checkInCount).toBe(1);
    expect((await events()).map((e) => e.type).sort()).toEqual(['check_in', 'duplicate_scan']);
  });

  it('concurrent check-in attempts yield exactly one check-in (§17.3)', async () => {
    const token = await approve(admin, registrationId);
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => call(checkIn, desk, { token, operationId: opId(`p${i}`) })),
    );
    expect(results.filter((r) => r.outcome === 'checked_in')).toHaveLength(1);
    expect(results.filter((r) => r.outcome === 'already_checked_in')).toHaveLength(4);
    expect((await events()).filter((e) => e.type === 'check_in')).toHaveLength(1);
  });

  it('a replayed request with the same payload never double-counts', async () => {
    const token = await approve(admin, registrationId);
    const operationId = opId('same');
    await call(checkIn, desk, { token, operationId });
    await call(checkIn, desk, { token, operationId });
    expect((await checkinRow())?.checkInCount).toBe(1);
  });

  it('refuses registrations that are not approved — approval and check-in are separate', async () => {
    await expectError(
      call(checkIn, desk, { registrationId, operationId: opId('n') }),
      'failed-precondition',
      /only approved/,
    );
  });

  it('does not trust arbitrary QR contents', async () => {
    await expectError(
      call(checkIn, desk, { token: randomBytes(32).toString('base64url'), operationId: opId('g') }),
      'not-found',
    );
    await expectError(
      call(checkIn, desk, { token: 'https://evil.example/qr', operationId: opId('u') }),
      'invalid-argument',
    );
    await expectError(call(checkIn, desk, { registrationId: 'guessed-id-123', operationId: opId('i') }), 'not-found');
  });

  it('only desk and Super Admin can check in', async () => {
    const token = await approve(admin, registrationId);
    await expectError(call(checkIn, volunteer, { token, operationId: opId('v') }), 'permission-denied');
    await expectError(call(checkIn, visitor, { token, operationId: opId('s') }), 'permission-denied');
  });
});

describe('check-in reversal', () => {
  it('only Super Admin reverses, with a reason; history is kept and re-check-in works', async () => {
    const token = await approve(admin, registrationId);
    await call(checkIn, desk, { token, operationId: opId('a') });
    await expectError(call(reverseCheckIn, desk, { registrationId, reason: 'Wrong person' }), 'permission-denied');
    await expectError(call(reverseCheckIn, admin, { registrationId, reason: '' }), 'invalid-argument');
    await call(reverseCheckIn, admin, { registrationId, reason: 'Scanned the wrong pass' });
    expect(await checkinRow()).toMatchObject({ status: 'reversed', reversalReason: 'Scanned the wrong pass' });
    expect((await auditEntries('checkin.reversed', registrationId)).length).toBe(1);

    const again = await call(checkIn, desk, { token, operationId: opId('b') });
    expect(again.outcome).toBe('checked_in');
    expect((await checkinRow())?.checkInCount).toBe(2);
    expect((await events()).map((e) => e.type)).toEqual(expect.arrayContaining(['check_in', 'reversal', 'check_in']));
  });
});

describe('desk search', () => {
  it('finds by reference code or name prefix with minimised results', async () => {
    const code = String((await row('registrations', { id: registrationId }))?.referenceCode);
    const byCode = await call(searchRegistrations, desk, { query: code.toLowerCase() });
    expect(byCode.results).toHaveLength(1);
    const byName = await call(searchRegistrations, desk, { query: 'asha' });
    expect(byName.results[0]).toMatchObject({ registrationId, fullName: 'Asha Rao', phoneLast4: '3210' });
    expect(JSON.stringify(byName.results)).not.toContain('@test.local');
  });

  it('is unavailable to visitors and volunteers', async () => {
    await expectError(call(searchRegistrations, visitor, { query: 'asha' }), 'permission-denied');
    await expectError(call(searchRegistrations, volunteer, { query: 'asha' }), 'permission-denied');
  });
});
