import { describe, expect, it } from 'vitest';
import { setUserRoleInput } from './auth';
import { createTaskInput } from './operations';
import { checkInInput, importRecordInput, linkRegistrationInput } from './registrations';

describe('schemas', () => {
  it('rejects capabilities that do not belong to the role', () => {
    expect(
      setUserRoleInput.safeParse({ uid: 'u1', role: 'desk', caps: ['approveHelpdeskContent'], reason: 'desk lead' })
        .success,
    ).toBe(true);
    expect(
      setUserRoleInput.safeParse({ uid: 'u1', role: 'volunteer', caps: ['approveTasks'], reason: 'nope' }).success,
    ).toBe(false);
    // Every desk account assigns volunteers now, so the old grant is no longer given to anyone.
    expect(
      setUserRoleInput.safeParse({ uid: 'u1', role: 'desk', caps: ['assignVisitors'], reason: 'old grant' }).success,
    ).toBe(false);
  });

  it('requires exactly one of token or registrationId for check-in', () => {
    const token = 'a'.repeat(43);
    expect(checkInInput.safeParse({ token, operationId: 'op-12345678' }).success).toBe(true);
    expect(checkInInput.safeParse({ registrationId: 'abc', operationId: 'op-12345678' }).success).toBe(true);
    expect(checkInInput.safeParse({ token, registrationId: 'abc', operationId: 'op-12345678' }).success).toBe(false);
    expect(checkInInput.safeParse({ operationId: 'op-12345678' }).success).toBe(false);
  });

  it('rejects arbitrary QR contents', () => {
    expect(checkInInput.safeParse({ token: 'https://evil.example/?x=1', operationId: 'op-12345678' }).success).toBe(
      false,
    );
    expect(checkInInput.safeParse({ token: '{"name":"Jane"}', operationId: 'op-12345678' }).success).toBe(false);
  });

  it('normalises reference codes', () => {
    expect(linkRegistrationInput.parse({ referenceCode: ' isf26-ab12cd34 ' }).referenceCode).toBe('ISF26-AB12CD34');
  });

  it('requires a source record id on imports', () => {
    expect(importRecordInput.safeParse({ fullName: 'Asha Rao' }).success).toBe(false);
    expect(importRecordInput.safeParse({ sourceRecordId: 'web-1', fullName: 'Asha Rao' }).success).toBe(true);
  });

  it('checks task due time after start', () => {
    const base = { operationId: 'op-12345678', teamId: 'food', title: 'Set up stalls' };
    expect(
      createTaskInput.safeParse({ ...base, startAt: '2026-12-18T04:00:00Z', dueAt: '2026-12-18T03:00:00Z' }).success,
    ).toBe(false);
    expect(
      createTaskInput.safeParse({ ...base, startAt: '2026-12-18T04:00:00Z', dueAt: '2026-12-18T05:00:00Z' }).success,
    ).toBe(true);
  });
});
