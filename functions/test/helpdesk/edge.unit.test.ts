/** HTTP entry points and the module boundary (HDP-05, HDP-24 section 4). */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fallbackPackFromEnv } from '../../src/helpdesk/edge/config';
import { createHelpdeskHandler, createOpsHandler } from '../../src/helpdesk/edge/handlers';
import { activateReady } from '../../src/helpdesk/ops/activate';
import { publicPackBody } from '@isf/shared/src/helpdesk/pack';
import { body, EVENT_ID, MemoryPorts, SECRET, signedPack } from './fixtures';

const ready = async () => {
  const ports = new MemoryPorts();
  await ports.publish(await signedPack(body(), 1), 1);
  await activateReady(ports, { secret: SECRET, production: false });
  return ports;
};
const post = (json: unknown, headers: Record<string, string> = {}) =>
  new Request('https://x.test/functions/v1/helpdesk', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(json),
  });

describe('helpdesk function', () => {
  it('answers with the reply and a trace ID header', async () => {
    const h = createHelpdeskHandler({ ports: await ready(), packSecret: SECRET, production: false });
    const res = await h(
      post(
        { type: 'ask', eventId: EVENT_ID, message: 'Where is the event held?' },
        { authorization: 'Bearer token-attendee', 'x-trace-id': 'trace-abc-123' },
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('x-trace-id')).toBe('trace-abc-123');
    expect(await res.json()).toMatchObject({ outcome: 'answer', answerId: 'venue', traceId: 'trace-abc-123' });
  });

  it('refuses bad requests with a safe JSON reply, never a raw error', async () => {
    const h = createHelpdeskHandler({ ports: await ready(), packSecret: SECRET, production: false });
    expect((await h(new Request('https://x.test', { method: 'GET' }))).status).toBe(405);
    expect((await h(new Request('https://x.test', { method: 'POST', body: 'not json' }))).status).toBe(400);
    expect((await h(post({ type: 'ask', eventId: EVENT_ID, message: 'x'.repeat(1001) }))).status).toBe(413);
    expect(
      (await h(post({ type: 'feedback', eventId: EVENT_ID, answerId: 'venue', reason: 'free text here' }))).status,
    ).toBe(400);
    const r = await h(post({ type: 'ask', eventId: 'Bad Event!', message: 'hi' }));
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ outcome: 'error', code: 'BAD_REQUEST' });
  });

  it('a failing background hook never breaks the reply (EdgeRuntime.waitUntil missing)', async () => {
    const ports = await ready();
    const start = Date.now();
    const h = createHelpdeskHandler({
      ports,
      packSecret: SECRET,
      production: false,
      background: () => {
        throw new TypeError('EdgeRuntime.waitUntil is not a function');
      },
      log: () => {},
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(start + 11_000); // counters are due, so the handler starts a background flush
      const res = await h(post({ type: 'ask', eventId: EVENT_ID, message: 'Where is the event held?' }));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ outcome: 'answer', answerId: 'venue' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('rate-limits one identity without affecting others (G-IN-02)', async () => {
    const h = createHelpdeskHandler({ ports: await ready(), packSecret: SECRET, production: false });
    const ask = (token: string) =>
      h(
        post(
          { type: 'ask', eventId: EVENT_ID, message: 'Where is the event held?' },
          { authorization: `Bearer ${token}` },
        ),
      );
    for (let i = 0; i < 30; i++) expect((await ask('token-attendee')).status).toBe(200);
    expect((await ask('token-attendee')).status).toBe(429);
    expect((await ask('token-staff')).status).toBe(200);
  });
});

describe('helpdesk-ops function', () => {
  const ops = async (ports?: MemoryPorts) =>
    createOpsHandler({
      ports: ports ?? (await ready()),
      packSecret: SECRET,
      production: false,
      opsSecret: 'ops-secret',
      syntheticUserToken: null,
    });
  const call = (json: unknown, secret?: string) =>
    new Request('https://x.test/functions/v1/helpdesk-ops', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(secret ? { 'x-helpdesk-ops-secret': secret } : {}) },
      body: JSON.stringify(json),
    });

  it('health is public and minimal', async () => {
    const res = await (await ops())(new Request('https://x.test/functions/v1/helpdesk-ops?action=health'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, events: [{ eventId: EVENT_ID, packVersion: 1 }] });
    const empty = await (await ops(new MemoryPorts()))(new Request('https://x.test/?action=health'));
    expect(empty.status).toBe(503);
  });

  it('scan and activate need the ops secret', async () => {
    const h = await ops();
    expect((await h(call({ action: 'scan' }))).status).toBe(401);
    expect((await h(call({ action: 'scan' }, 'wrong'))).status).toBe(401);
    const res = await h(call({ action: 'scan' }, 'ops-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ overall: 'PASS', text: expect.stringContaining('RESULT') });
    expect((await h(call({ action: 'activate' }, 'ops-secret'))).status).toBe(200);
  });
});

describe('module boundary (HD-04, HDP-24 section 4)', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
    });
  const root = join(__dirname, '../../src/helpdesk');

  it('Help Desk code imports only its own files, the shared pack schema and zod', () => {
    const bad: string[] = [];
    for (const f of files(root)) {
      for (const [, spec] of readFileSync(f, 'utf8').matchAll(/from '([^']+)'/g)) {
        const ok =
          spec === 'zod' ||
          spec === '@isf/shared/src/helpdesk/pack' ||
          // The running mode is a contract too: the api writes it, the Help Desk only reads it.
          spec === '@isf/shared/src/helpdesk/modes' ||
          (spec!.startsWith('.') && join(f, '..', spec!).startsWith(root));
        if (!ok) bad.push(`${f.slice(root.length)} -> ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('every engine stage folder has a README', () => {
    const engine = join(root, 'engine');
    const stages = readdirSync(engine).filter((d) => statSync(join(engine, d)).isDirectory());
    expect(stages.filter((d) => !readdirSync(join(engine, d)).includes('README.md'))).toEqual([]);
  });
});

describe('HT-O04: public answers from a new worker while the database is down', () => {
  it('answers public questions from the fallback pack and fails personal ones gracefully', async () => {
    const ports = new MemoryPorts();
    ports.failDb = true;
    const pub = await signedPack(publicPackBody(body()), 1, SECRET, EVENT_ID, 'public');
    const h = createHelpdeskHandler({ ports, packSecret: SECRET, production: false, fallbackPack: async () => pub });
    const ask = async (message: string) =>
      (await h(post({ type: 'ask', eventId: EVENT_ID, message }, { authorization: 'Bearer token-staff' }))).json();
    expect(await ask('Where is the event held?')).toMatchObject({ outcome: 'answer', answerId: 'venue' });
    // Not in the public copy: never answered from it, even for a staff user.
    expect(await ask('When is the staff briefing?')).not.toMatchObject({ outcome: 'answer' });
  });

  it('HELPDESK_FALLBACK_PACK_URL: https (or a local host) only, one file per event', async () => {
    const env = (v: string) => (n: string) => (n === 'HELPDESK_FALLBACK_PACK_URL' ? v : undefined);
    for (const bad of ['', 'ftp://x.test/p', 'http://evil.test/p', 'javascript:alert(1)']) {
      expect(fallbackPackFromEnv(env(bad))).toBeUndefined();
    }
    const fetcher = vi.fn(async () => new Response('{"pack":1}'));
    const read = fallbackPackFromEnv(env('https://isf.test/fallback/pack/'), fetcher as unknown as typeof fetch)!;
    expect(await read(EVENT_ID)).toBe('{"pack":1}');
    expect(fetcher).toHaveBeenCalledWith(`https://isf.test/fallback/pack/${EVENT_ID}.json`, expect.anything());
    const missing = fallbackPackFromEnv(
      env('https://isf.test/p'),
      (async () => new Response('', { status: 404 })) as typeof fetch,
    )!;
    await expect(missing(EVENT_ID)).rejects.toThrow('404');
  });
});
