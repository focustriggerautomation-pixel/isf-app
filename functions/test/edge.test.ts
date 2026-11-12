import { describe, expect, it } from 'vitest';
import { createApiHandler } from '../src/edge/api';
import { createPushHandler } from '../src/edge/push';
import { createUser, rows, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };

/** Tokens are opaque here: "token-<uid>" verifies as that user. */
const handler = createApiHandler({
  verifyToken: async (jwt) => (jwt.startsWith('token-') ? jwt.slice(6) : null),
});
const post = (body: unknown, user?: TestUser) =>
  handler(
    new Request('https://x.test/functions/v1/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(user ? { authorization: `Bearer token-${user.uid}` } : {}) },
      body: JSON.stringify(body),
    }),
  );

describe('api Edge Function', () => {
  it('runs an operation as the verified caller and wraps the result', async () => {
    await createUser(admin);
    const res = await post({ name: 'getDashboardStats', data: {} }, admin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { registrations: { total: number } } };
    expect(body.data.registrations.total).toBe(0);
  });

  it('maps business errors to HTTP status codes with a safe message', async () => {
    await createUser(lead);
    const res = await post({ name: 'getDashboardStats', data: {} }, lead);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: 'permission-denied' } });
    const bad = await post({ name: 'checkIn', data: { token: 'not a token' } }, lead);
    expect(bad.status).toBe(400);
  });

  it('treats forged or malformed tokens as signed out, and odd bodies as bad requests', async () => {
    await createUser(admin);
    const raw = (body: string, authorization?: string) =>
      handler(
        new Request('https://x.test/functions/v1/api', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
          body,
        }),
      );
    const call = JSON.stringify({ name: 'getDashboardStats', data: {} });
    // The verifier rejects these, so the operation runs with no caller.
    for (const auth of ['Bearer forged.jwt.value', 'Bearer ', `Basic token-${admin.uid}x`, 'token-']) {
      expect((await raw(call, auth)).status).toBe(401);
    }
    expect((await raw('{not json', `Bearer token-${admin.uid}`)).status).toBe(400);
    for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect((await raw(JSON.stringify({ name, data: {} }), `Bearer token-${admin.uid}`)).status).toBe(404);
    }
    // A caller-supplied uid in the body is ignored: identity comes only from the token.
    const spoof = await raw(JSON.stringify({ name: 'getDashboardStats', data: {}, uid: admin.uid }));
    expect(spoof.status).toBe(401);
  });

  it('rejects missing tokens, unknown operations and non-POST requests', async () => {
    expect((await post({ name: 'getDashboardStats', data: {} })).status).toBe(401);
    expect((await post({ name: 'dropDatabase', data: {} }, admin)).status).toBe(404);
    expect((await handler(new Request('https://x.test', { method: 'GET' }))).status).toBe(405);
    expect((await handler(new Request('https://x.test', { method: 'OPTIONS' }))).status).toBe(200);
  });

  describe('trace ID', () => {
    const withTrace = (traceId?: string) =>
      handler(
        new Request('https://x.test/functions/v1/api', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(traceId ? { 'x-trace-id': traceId } : {}) },
          body: JSON.stringify({ name: 'getDashboardStats', data: {} }),
        }),
      );

    it('is generated when absent, and matches in header and body, even on errors', async () => {
      const res = await withTrace();
      expect(res.status).toBe(401);
      const header = res.headers.get('x-trace-id');
      expect(header).toMatch(/^[0-9a-f-]{36}$/);
      expect(await res.json()).toMatchObject({ traceId: header, error: { code: 'unauthenticated' } });
    });

    it('keeps a valid caller-supplied ID and replaces an unsafe one', async () => {
      expect((await withTrace('hd-trace_0123456789')).headers.get('x-trace-id')).toBe('hd-trace_0123456789');
      const unsafe = await withTrace('bad id with spaces');
      expect(unsafe.headers.get('x-trace-id')).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('is stamped on the audit rows of the operation, separately for concurrent requests', async () => {
      const [v1, v2]: TestUser[] = [
        { uid: uid('visitor-1'), role: 'visitor' },
        { uid: uid('visitor-2'), role: 'visitor' },
      ];
      await Promise.all([admin, v1!, v2!].map(createUser));
      const setRole = (target: TestUser, traceId?: string) =>
        handler(
          new Request('https://x.test/functions/v1/api', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer token-${admin.uid}`,
              ...(traceId ? { 'x-trace-id': traceId } : {}),
            },
            body: JSON.stringify({
              name: 'setUserRole',
              data: { uid: target.uid, role: 'volunteer', reason: 'Trace test' },
            }),
          }),
        );
      const [r1, r2, r3] = await Promise.all([
        setRole(v1!, 'trace-visitor-one'),
        setRole(v2!, 'trace-visitor-two'),
        setRole(v1!),
      ]);
      expect([r1.status, r2.status, r3.status]).toEqual([200, 200, 200]);
      const audited = async (target: TestUser) =>
        (
          await rows<{ correlationId: string | null }>('audit_logs', {
            action: 'user.role_change',
            entityId: target.uid,
          })
        ).map((r) => r.correlationId);
      expect(await audited(v2!)).toEqual(['trace-visitor-two']);
      const forV1 = await audited(v1!);
      expect(forV1).toContain('trace-visitor-one');
      expect(forV1).toContain(r3.headers.get('x-trace-id'));
    });

    it('is also returned for success, unknown operations and bad methods', async () => {
      await createUser(admin);
      const ok = await post({ name: 'getDashboardStats', data: {} }, admin);
      expect(ok.headers.get('x-trace-id')).toBeTruthy();
      expect((await post({ name: 'nope', data: {} }, admin)).headers.get('x-trace-id')).toBeTruthy();
      expect((await handler(new Request('https://x.test', { method: 'GET' }))).headers.get('x-trace-id')).toBeTruthy();
    });
  });
});

describe('push Edge Function', () => {
  const push = createPushHandler({ secret: 'shh', sender: { send: async () => [] } });
  it('requires the webhook secret', async () => {
    const req = (secret?: string) =>
      new Request('https://x.test/functions/v1/push', {
        method: 'POST',
        headers: secret ? { 'x-push-secret': secret } : {},
      });
    expect((await push(req())).status).toBe(401);
    expect((await push(req('wrong'))).status).toBe(401);
    expect((await push(req('shh'))).status).toBe(200);
  });
});
