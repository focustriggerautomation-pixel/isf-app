import { describe, expect, it } from 'vitest';
import { sanitizeDetails } from '../src/core/audit';
import { fromRejection } from '../src/core/errors';
import { idempotencyKey } from '../src/core/idempotency';
import { secretMatches } from '../src/core/secrets';

describe('audit details', () => {
  it('drops secrets and contact data and truncates long values', () => {
    const out = sanitizeDetails({
      reason: 'x'.repeat(400),
      token: 'abc',
      email: 'a@b.c',
      phone: '123',
      toRole: 'desk',
    });
    expect(out).toEqual({ reason: 'x'.repeat(300), toRole: 'desk' });
  });
});

describe('errors', () => {
  it('maps state machine rejections to API error codes', () => {
    expect(fromRejection({ ok: false, code: 'forbidden', message: 'no' }).code).toBe('permission-denied');
    expect(fromRejection({ ok: false, code: 'reason_required', message: 'why' }).code).toBe('invalid-argument');
    expect(fromRejection({ ok: false, code: 'invalid_transition', message: 'bad' }).code).toBe('failed-precondition');
  });
});

describe('idempotency keys', () => {
  it('are scoped by caller and operation', async () => {
    const key = await idempotencyKey('u1', 'op', 'id');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(await idempotencyKey('u1', 'op', 'id')).toBe(key);
    expect(await idempotencyKey('u2', 'op', 'id')).not.toBe(key);
    expect(await idempotencyKey('u1', 'other', 'id')).not.toBe(key);
  });
});

describe('secretMatches', () => {
  it('accepts only the exact secret and fails closed when none is configured', async () => {
    expect(await secretMatches('s3cret-value', 's3cret-value')).toBe(true);
    expect(await secretMatches('s3cret-valuX', 's3cret-value')).toBe(false);
    expect(await secretMatches('s3cret', 's3cret-value')).toBe(false);
    expect(await secretMatches(null, 's3cret-value')).toBe(false);
    expect(await secretMatches('', '')).toBe(false);
    expect(await secretMatches('anything', '')).toBe(false);
  });
});
