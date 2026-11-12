/** Website and WhatsApp channels (HDP-09 sections 3 and 4, HT-S01, HT-S07, HT-S08, HT-S16, HT-S18). */
import { describe, expect, it } from 'vitest';
import { createHelpdeskHandler, createOpsHandler, createWhatsAppHandler } from '../../src/helpdesk/edge/handlers';
import { appOriginsFromEnv, websiteConfigFromEnv, whatsappConfigFromEnv } from '../../src/helpdesk/edge/config';
import {
  issueSession,
  turnstileBotCheck,
  verifySession,
  WEBSITE_SESSION_MS,
} from '../../src/helpdesk/adapters/website';
import {
  graphClient,
  listMessage,
  parseWebhook,
  type OutgoingMessage,
} from '../../src/helpdesk/adapters/whatsapp/meta';
import {
  OTP_RULES,
  canSendCode,
  emptySession,
  sessionEnd,
  withCodeSent,
} from '../../src/helpdesk/adapters/whatsapp/otp';
import { decrypt, encrypt, importKey, numberHash } from '../../src/helpdesk/adapters/whatsapp/secure';
import {
  MAX_SEND_ATTEMPTS,
  processInbound,
  sendQueued,
  sweep,
  toWhatsApp,
  type WhatsAppConfig,
} from '../../src/helpdesk/adapters/whatsapp/worker';
import { activateReady } from '../../src/helpdesk/ops/activate';
import { hmacSha256Hex } from '../../src/helpdesk/pack/crypto';
import { body, engine, EVENT_ID, loaded, MemoryPorts, SECRET, signedPack } from './fixtures';

const ORIGIN = 'https://help.example.test';
const SESSION_SECRET = 's'.repeat(32);
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const APP_SECRET = 'meta-app-secret';
const NUMBER = '919000012345';

const ready = async (b = body()) => {
  const ports = new MemoryPorts();
  await ports.publish(await signedPack(b, 1), 1);
  await activateReady(ports, { secret: SECRET, production: false });
  return ports;
};

// --- website -----------------------------------------------------------------------------------

const site = async (ports?: MemoryPorts, botOk = true) =>
  createHelpdeskHandler({
    ports: ports ?? (await ready()),
    packSecret: SECRET,
    production: false,
    website: {
      allowedOrigins: [ORIGIN],
      sessionSecret: SESSION_SECRET,
      botCheck: async () => ({ ok: botOk, hostname: botOk ? 'help.example.test' : null }),
    },
  });
const browser = (json: unknown, headers: Record<string, string> = {}, origin = ORIGIN) =>
  new Request('https://x.test/functions/v1/helpdesk', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, 'x-forwarded-for': '203.0.113.9', ...headers },
    body: JSON.stringify(json),
  });
const newSession = async (h: (r: Request) => Promise<Response>) => {
  const res = await h(browser({ type: 'session', eventId: EVENT_ID, botToken: 'turnstile-token' }));
  expect(res.status).toBe(200);
  return ((await res.json()) as { sessionToken: string }).sessionToken;
};

describe('app web build (HQ-30)', () => {
  const APP = 'https://app.example.test';
  const withApp = async (website = true) =>
    createHelpdeskHandler({
      ports: await ready(),
      packSecret: SECRET,
      production: false,
      appOrigins: [APP],
      ...(website
        ? {
            website: {
              allowedOrigins: [ORIGIN],
              sessionSecret: SESSION_SECRET,
              botCheck: async () => ({ ok: true, hostname: null }),
            },
          }
        : {}),
    });
  const ask = (origin: string, token?: string) =>
    browser(
      { type: 'ask', eventId: EVENT_ID, message: 'What is my registration status?' },
      token ? { authorization: `Bearer ${token}` } : {},
      origin,
    );

  it('a signed-in user on an app origin uses the app channel, with CORS for that origin', async () => {
    const h = await withApp();
    const res = await h(ask(APP, 'token-attendee'));
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(APP);
    expect(await res.json()).toMatchObject({ outcome: 'answer', answerId: 'reg-status' });
  });

  it('the preflight for an app origin allows the auth headers; the help page keeps its own', async () => {
    const h = await withApp();
    const pre = (origin: string) => h(new Request('https://x.test/', { method: 'OPTIONS', headers: { origin } }));
    const app = (await pre(APP)).headers.get('access-control-allow-headers')!;
    expect(app).toContain('authorization');
    expect(app).not.toContain('x-helpdesk-session');
    const page = (await pre(ORIGIN)).headers.get('access-control-allow-headers')!;
    expect(page).not.toContain('authorization');
  });

  it('a token sent from the help page origin does not open the app channel', async () => {
    const h = await withApp();
    const res = await h(ask(ORIGIN, 'token-attendee'));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: 'TOKEN_INVALID' });
  });

  it('works without the website channel, and refuses any other browser origin', async () => {
    const h = await withApp(false);
    expect((await h(ask(APP, 'token-attendee'))).status).toBe(200);
    const other = await h(ask('https://evil.example', 'token-attendee'));
    expect(other.status).toBe(403);
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('reads exact app origins from HELPDESK_APP_ORIGINS and drops wildcards', () => {
    expect(appOriginsFromEnv(() => `${APP}, https://*.example.test, *, http://localhost:8081`)).toEqual([
      APP,
      'http://localhost:8081',
    ]);
    expect(appOriginsFromEnv(() => undefined)).toEqual([]);
  });
});

describe('website channel', () => {
  it('passes the bot check once, then answers public questions with CORS for that origin only', async () => {
    const h = await site();
    const token = await newSession(h);
    const res = await h(
      browser({ type: 'ask', eventId: EVENT_ID, message: 'Where is the event held?' }, { 'x-helpdesk-session': token }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(await res.json()).toMatchObject({ outcome: 'answer', answerId: 'venue' });
  });

  it('never gives personal answers or help requests on the website (HT-S18, D-013e)', async () => {
    const ports = await ready();
    const h = await site(ports);
    const token = await newSession(h);
    const res = await h(
      browser(
        { type: 'ask', eventId: EVENT_ID, message: 'What is my registration status?' },
        { 'x-helpdesk-session': token },
      ),
    );
    expect(((await res.json()) as { outcome: string }).outcome).not.toBe('answer');
    expect(ports.lookupCalls).toBe(0);
    const help = await h(
      browser(
        { type: 'help', eventId: EVENT_ID, operationId: 'op-1', description: 'x' },
        { 'x-helpdesk-session': token },
      ),
    );
    expect(help.status).toBe(400);
    expect(ports.helpRequests).toEqual([]);
  });

  it('HT-S07: refuses unknown origins, missing or forged sessions, and failed bot checks', async () => {
    const h = await site();
    const evil = await h(browser({ type: 'start', eventId: EVENT_ID }, {}, 'https://evil.example'));
    expect(evil.status).toBe(403);
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    expect((await h(browser({ type: 'start', eventId: EVENT_ID }))).status).toBe(401);
    const forged = (await issueSession('x'.repeat(32), EVENT_ID, ORIGIN)).token;
    expect((await h(browser({ type: 'start', eventId: EVENT_ID }, { 'x-helpdesk-session': forged }))).status).toBe(401);
    const noBot = await site(undefined, false);
    expect((await noBot(browser({ type: 'session', eventId: EVENT_ID, botToken: 't' }))).status).toBe(403);
  });

  it('answers the CORS preflight only for allowed origins', async () => {
    const h = await site();
    const pre = (origin: string) => h(new Request('https://x.test/', { method: 'OPTIONS', headers: { origin } }));
    expect((await pre(ORIGIN)).status).toBe(204);
    expect((await pre(ORIGIN)).headers.get('access-control-allow-headers')).toContain('x-helpdesk-session');
    expect((await pre('https://evil.example')).status).toBe(403);
  });

  it('caps new sessions per network source (HT-S08)', async () => {
    const h = await site();
    for (let i = 0; i < 20; i++) await newSession(h);
    const res = await h(browser({ type: 'session', eventId: EVENT_ID, botToken: 't' }));
    expect(res.status).toBe(429);
  });

  it('a session is bound to its origin and event, and expires after 30 minutes (HT-S07, HT-S16)', async () => {
    const now = Date.now();
    const { token } = await issueSession(SESSION_SECRET, EVENT_ID, ORIGIN, now);
    expect(await verifySession(SESSION_SECRET, token, ORIGIN, EVENT_ID, now + 1000)).not.toBeNull();
    expect(await verifySession(SESSION_SECRET, token, 'https://other.test', EVENT_ID, now)).toBeNull();
    expect(await verifySession(SESSION_SECRET, token, ORIGIN, 'other-event', now)).toBeNull();
    expect(await verifySession(SESSION_SECRET, token, ORIGIN, EVENT_ID, now + WEBSITE_SESSION_MS)).toBeNull();
    const [b] = token.split('.');
    expect(await verifySession(SESSION_SECRET, `${b}.${'0'.repeat(64)}`, ORIGIN, EVENT_ID, now)).toBeNull();
  });

  it('the app path is unchanged when the website is configured (no Origin header)', async () => {
    const h = await site();
    const res = await h(
      new Request('https://x.test/', {
        method: 'POST',
        headers: { authorization: 'Bearer token-attendee' },
        body: JSON.stringify({ type: 'ask', eventId: EVENT_ID, message: 'What is my registration status?' }),
      }),
    );
    expect(await res.json()).toMatchObject({ outcome: 'answer', answerId: 'reg-status' });
  });

  it('Turnstile: success and hostname come from siteverify; errors fail closed', async () => {
    const ok = turnstileBotCheck(
      'secret',
      (async () => new Response(JSON.stringify({ success: true, hostname: 'help.example.test' }))) as typeof fetch,
    );
    expect(await ok('tok', '1.2.3.4')).toEqual({ ok: true, hostname: 'help.example.test' });
    const down = turnstileBotCheck('secret', (async () => {
      throw new Error('network');
    }) as typeof fetch);
    expect(await down('tok', null)).toEqual({ ok: false, hostname: null });
    expect(await ok('', null)).toEqual({ ok: false, hostname: null });
  });

  it('stays closed unless every website secret is set', () => {
    const env = (vars: Record<string, string>) => (n: string) => vars[n];
    expect(websiteConfigFromEnv(env({}))).toBeUndefined();
    expect(
      websiteConfigFromEnv(
        env({ HELPDESK_ALLOWED_ORIGINS: ORIGIN, HELPDESK_SESSION_SECRET: 'short', TURNSTILE_SECRET: 't' }),
      ),
    ).toBeUndefined();
    expect(
      websiteConfigFromEnv(
        env({
          HELPDESK_ALLOWED_ORIGINS: `${ORIGIN}, *`,
          HELPDESK_SESSION_SECRET: SESSION_SECRET,
          TURNSTILE_SECRET: 't',
        }),
      )?.allowedOrigins,
    ).toEqual([ORIGIN]);
  });
});

// --- WhatsApp ----------------------------------------------------------------------------------

class FakeGraph {
  sent: { to: string; message: OutgoingMessage }[] = [];
  responses: number[] = [];
  async send(to: string, message: OutgoingMessage) {
    const status = this.responses.shift() ?? 200;
    if (status === 200) {
      this.sent.push({ to, message });
      return { ok: true as const };
    }
    return { ok: false as const, retry: status === 429 || status >= 500, status };
  }
}

const waConfig = async (graph = new FakeGraph()): Promise<WhatsAppConfig> => ({
  appSecret: APP_SECRET,
  verifyToken: 'verify-me',
  numberSecret: 'number-secret',
  key: await importKey(KEY),
  graph,
  otpTemplate: { name: 'helpdesk_code', language: 'en' },
  eventId: EVENT_ID,
});

const webhook = (messages: Record<string, unknown>[]) =>
  JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { messages } }] }],
  });
const text = (id: string, body: string) => ({ id, from: NUMBER, type: 'text', text: { body } });
const signed = async (raw: string, secret = APP_SECRET) =>
  new Request('https://x.test/functions/v1/helpdesk-whatsapp', {
    method: 'POST',
    headers: { 'x-hub-signature-256': `sha256=${await hmacSha256Hex(secret, raw)}` },
    body: raw,
  });

async function waSetup() {
  const ports = await ready();
  const graph = new FakeGraph();
  const cfg = await waConfig(graph);
  const pending: Promise<unknown>[] = [];
  const h = createWhatsAppHandler({
    ports,
    packSecret: SECRET,
    production: false,
    whatsapp: cfg,
    background: (p) => void pending.push(p),
  });
  const deliver = async (raw: string) => {
    const res = await h(await signed(raw));
    await Promise.all(pending.splice(0));
    return res;
  };
  return { ports, graph, cfg, h, deliver };
}

const bodies = (g: FakeGraph) =>
  g.sent.map((s) =>
    s.message.type === 'text'
      ? s.message.text.body
      : s.message.type === 'interactive'
        ? s.message.interactive.body.text
        : `template:${s.message.template.name}`,
  );
const codeIn = (g: FakeGraph) => {
  const t = g.sent.find((s) => s.message.type === 'template')!.message;
  return t.type === 'template' ? t.template.components[0]!.parameters[0]!.text : '';
};

describe('WhatsApp webhook', () => {
  it('answers the verification GET only with the right token', async () => {
    const { h } = await waSetup();
    const get = (token: string) =>
      h(new Request(`https://x.test/?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345`));
    expect(await (await get('verify-me')).text()).toBe('12345');
    expect((await get('wrong')).status).toBe(403);
  });

  it('rejects a bad signature and stores nothing (HT-S01)', async () => {
    const { h, ports } = await waSetup();
    const raw = webhook([text('m1', 'hi')]);
    expect((await h(await signed(raw, 'wrong-secret'))).status).toBe(401);
    const noSig = new Request('https://x.test/', { method: 'POST', body: raw });
    expect((await h(noSig)).status).toBe(401);
    expect(ports.inbound.size).toBe(0);
  });

  it('stores the number only as a hash and the message only encrypted; payload cleared once answered', async () => {
    const { deliver, ports, cfg } = await waSetup();
    expect((await deliver(webhook([text('m1', 'Where is the event held?')]))).status).toBe(200);
    const row = ports.inbound.get('m1')!;
    expect(row.numberHash).toBe(await numberHash(cfg.numberSecret, NUMBER));
    expect(JSON.stringify([...ports.inbound.values(), ...ports.sessions.values()])).not.toContain(NUMBER);
    expect(row.status).toBe('answered');
    expect(row.payload).toBe('');
    expect(ports.outbound.every((o) => o.status === 'sent' && o.toNumber === '')).toBe(true);
  });

  it('returns 500 when storing fails, so Meta delivers again (FM-07)', async () => {
    const { h, ports } = await waSetup();
    ports.waStoreInbound = async () => {
      throw new Error('db down');
    };
    expect((await h(await signed(webhook([text('m1', 'hi')])))).status).toBe(500);
  });

  it('HT-S02: a re-delivered message is answered once', async () => {
    const { deliver, graph } = await waSetup();
    const raw = webhook([text('m1', 'hi')]);
    await deliver(raw);
    const first = graph.sent.length;
    await deliver(raw);
    expect(graph.sent.length).toBe(first);
  });

  it('HT-S17: OTP: no answers before verification; the right code verifies and starts the chat', async () => {
    const { deliver, graph } = await waSetup();
    await deliver(webhook([text('m1', 'Where is the event held?')]));
    expect(bodies(graph)).toEqual(['template:helpdesk_code', '[wa_verify_prompt]']);
    expect(bodies(graph).join(' ')).not.toContain('main campus hall');

    // Another message while the code is pending: asked again, no second (paid) code.
    await deliver(webhook([text('m2', 'hello?')]));
    expect(graph.sent.filter((s) => s.message.type === 'template')).toHaveLength(1);

    await deliver(webhook([text('m3', codeIn(graph))]));
    expect(bodies(graph)).toContain('[wa_verified]');
    graph.sent = [];
    await deliver(webhook([text('m4', 'Where is the event held?')]));
    expect(bodies(graph).join(' ')).toContain('At the main campus hall.');
  });

  it('HT-S17: OTP: five wrong codes lock the number for 30 minutes', async () => {
    const { deliver, graph, ports } = await waSetup();
    await deliver(webhook([text('m1', 'hi')]));
    const right = codeIn(graph);
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < OTP_RULES.maxWrongTries; i++) await deliver(webhook([text(`w${i}`, wrong)]));
    expect(bodies(graph).filter((b) => b === '[wa_code_wrong]')).toHaveLength(OTP_RULES.maxWrongTries - 1);
    expect(bodies(graph)).toContain('[wa_locked]');
    graph.sent = [];
    await deliver(webhook([text('late', right)]));
    expect(bodies(graph)).toEqual(['[wa_locked]']);
    const s = [...ports.sessions.values()][0]!;
    expect(Date.parse(s.lockoutUntil!) - Date.now()).toBeGreaterThan(29 * 60_000);
  });

  it('HT-S17: OTP limits: 3 codes per hour per number, and a daily cap', () => {
    const now = new Date('2026-12-18T10:00:00Z');
    let s = emptySession('h');
    for (let i = 0; i < OTP_RULES.maxSendsPerHour; i++) {
      expect(canSendCode(s, now)).toBe(true);
      s = withCodeSent(s, 'x', now);
    }
    expect(canSendCode(s, now)).toBe(false);
    expect(canSendCode(s, new Date(now.getTime() + 3_600_001))).toBe(true);
    s = { ...s, sendsWindowStart: null, sendsInWindow: 0, sendsToday: OTP_RULES.maxSendsPerDay };
    expect(canSendCode(s, now)).toBe(false);
  });

  it('the verified session lasts until the end of the last event day in the event timezone', () => {
    const during = new Date('2026-12-18T10:00:00Z');
    // 20 Dec 23:59:59.999 in Asia/Kolkata (UTC+5:30) is 20 Dec 18:29:59.999 UTC.
    expect(sessionEnd('2026-12-20', 'Asia/Kolkata', during).toISOString()).toBe('2026-12-20T18:29:59.999Z');
    const after = new Date('2026-12-21T10:00:00Z');
    expect(sessionEnd('2026-12-20', 'Asia/Kolkata', after).getTime()).toBe(after.getTime() + 24 * 3_600_000);
  });

  it('never calls the personal lookup, even after verification (OS-27, HT-S18)', async () => {
    const { deliver, graph, ports } = await waSetup();
    await deliver(webhook([text('m1', 'hi')]));
    await deliver(webhook([text('m2', codeIn(graph))]));
    await deliver(webhook([text('m3', 'What is my registration status?')]));
    expect(ports.lookupCalls).toBe(0);
    expect(bodies(graph).join(' ')).not.toContain('ISF26-');
  });

  it('a picked list row becomes an answer choice or a quick prompt', async () => {
    const { deliver, graph } = await waSetup();
    await deliver(webhook([text('m1', 'hi')]));
    await deliver(webhook([text('m2', codeIn(graph))]));
    graph.sent = [];
    await deliver(
      webhook([{ id: 'm3', from: NUMBER, type: 'interactive', interactive: { list_reply: { id: 'ask:qp-venue' } } }]),
    );
    expect(bodies(graph).join(' ')).toContain('At the main campus hall.');
  });
});

describe('WhatsApp formats and sender', () => {
  it('parses text and list replies; ignores other fields', () => {
    const parsed = parseWebhook({
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  text('a', 'hello'),
                  { id: 'b', from: NUMBER, type: 'interactive', interactive: { list_reply: { id: 'ans:venue' } } },
                  { id: 'c', from: NUMBER, type: 'image' },
                ],
                statuses: [{ status: 'delivered' }],
              },
            },
            { field: 'account_update', value: { messages: [text('z', 'no')] } },
          ],
        },
      ],
    });
    expect(parsed.messages).toEqual([
      { id: 'a', from: NUMBER, text: 'hello', choiceId: null },
      { id: 'b', from: NUMBER, text: null, choiceId: 'ans:venue' },
      { id: 'c', from: NUMBER, text: null, choiceId: null },
    ]);
    expect(parsed.statuses).toEqual(['delivered']);
    expect(parseWebhook('junk')).toEqual({ messages: [], statuses: [] });
  });

  it('lists keep Meta limits: 10 rows, 24-character titles, 72-character descriptions', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: `r${i}`,
      label: `A long option label number ${i} that goes on and on and on and on and on`,
    }));
    const m = listMessage('Pick one', 'Options', rows);
    if (m.type !== 'interactive') throw new Error('not a list');
    const out = m.interactive.action.sections[0]!.rows;
    expect(out).toHaveLength(10);
    expect(out.every((r) => r.title.length <= 24 && (r.description?.length ?? 0) <= 72)).toBe(true);
  });

  it('puts the safety block first and choices in a list', async () => {
    const pack = await loaded();
    const { deps } = engine(pack);
    const { handle } = await import('../../src/helpdesk/engine/pipeline');
    const reply = await handle(
      {
        traceId: 't',
        channel: 'whatsapp',
        eventId: EVENT_ID,
        token: null,
        action: { type: 'ask', text: 'parking' },
        misses: 0,
      },
      deps,
    );
    const out = toWhatsApp(reply, pack);
    expect(out.at(-1)!.type).toBe(reply.choices.length || reply.suggestions.length ? 'interactive' : 'text');
    const safety = await handle(
      {
        traceId: 't',
        channel: 'whatsapp',
        eventId: EVENT_ID,
        token: null,
        action: { type: 'ask', text: 'I feel unsafe, someone is following me' },
        misses: 0,
      },
      deps,
    );
    expect(safety.safety).toBeTruthy();
    const first = toWhatsApp(safety, pack)[0]!;
    expect(first.type === 'text' && first.text.body).toContain('nearest volunteer');
  });

  it('retries rate limits and server errors with a cap, then gives up and clears the number (FM-10)', async () => {
    const ports = new MemoryPorts();
    const graph = new FakeGraph();
    const cfg = await waConfig(graph);
    const deps = { ports, engine: engine(null, ports).deps, cfg };
    await ports.waEnqueue(
      await encrypt(cfg.key, NUMBER),
      await encrypt(cfg.key, JSON.stringify({ type: 'text', text: { body: 'a' } })),
    );
    graph.responses = [429];
    expect(await sendQueued(deps, 5)).toEqual({ sent: 0, retried: 1, failed: 0 });
    expect(await sendQueued(deps, 5)).toEqual({ sent: 1, retried: 0, failed: 0 });
    expect(graph.sent[0]!.to).toBe(NUMBER);

    await ports.waEnqueue(
      await encrypt(cfg.key, NUMBER),
      await encrypt(cfg.key, JSON.stringify({ type: 'text', text: { body: 'b' } })),
    );
    graph.responses = Array(MAX_SEND_ATTEMPTS + 1).fill(500);
    for (let i = 0; i < MAX_SEND_ATTEMPTS; i++) await sendQueued(deps, 5);
    const last = ports.outbound.at(-1)!;
    expect(last.status).toBe('failed');
    expect(last.toNumber).toBe('');
    await deps.engine.counters.flush();
    expect(ports.failureRows.map((f) => f.code)).toContain('WA_SEND_FAILED');

    await ports.waEnqueue(
      await encrypt(cfg.key, NUMBER),
      await encrypt(cfg.key, '{"type":"text","text":{"body":"c"}}'),
    );
    graph.responses = [400];
    expect(await sendQueued(deps, 5)).toEqual({ sent: 0, retried: 0, failed: 1 });
  });

  it('the sweeper re-processes a message a stopped worker left behind', async () => {
    const ports = await ready();
    const graph = new FakeGraph();
    const cfg = await waConfig(graph);
    const deps = { ports, engine: engine(await loaded(), ports).deps, cfg };
    const payload = await encrypt(cfg.key, JSON.stringify({ from: NUMBER, text: 'hi', choiceId: null }));
    await ports.waStoreInbound({
      metaMessageId: 'left',
      numberHash: await numberHash(cfg.numberSecret, NUMBER),
      payload,
      traceId: 't',
    });
    expect(await sweep(deps)).toBe(1);
    expect(ports.inbound.get('left')!.status).toBe('answered');
    expect(ports.outbound.length).toBeGreaterThan(0);
  });

  it('an unreadable payload is marked failed, not retried forever', async () => {
    const ports = new MemoryPorts();
    const cfg = await waConfig();
    const deps = { ports, engine: engine(null, ports).deps, cfg };
    await ports.waStoreInbound({
      metaMessageId: 'bad',
      numberHash: 'h',
      payload: 'bm90IGVuY3J5cHRlZA==',
      traceId: 't',
    });
    await processInbound(deps, {
      metaMessageId: 'bad',
      numberHash: 'h',
      payload: 'bm90IGVuY3J5cHRlZA==',
      traceId: 't',
    });
    expect(ports.inbound.get('bad')!.status).toBe('failed');
  });

  it('encryption round-trips and the Graph client calls the messages endpoint with the token', async () => {
    const key = await importKey(KEY);
    expect(await decrypt(key, await encrypt(key, 'hello'))).toBe('hello');
    await expect(importKey(btoa('short'))).rejects.toThrow();
    const calls: { url: string; init: RequestInit }[] = [];
    const g = graphClient({
      accessToken: 'tok',
      phoneNumberId: '123',
      version: 'v23.0',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response('{}', { status: calls.length === 1 ? 200 : 503 });
      }) as unknown as typeof fetch,
    });
    expect(await g.send(NUMBER, { type: 'text', text: { body: 'x', preview_url: false } })).toEqual({ ok: true });
    expect(await g.send(NUMBER, { type: 'text', text: { body: 'x', preview_url: false } })).toEqual({
      ok: false,
      retry: true,
      status: 503,
    });
    expect(calls[0]!.url).toBe('https://graph.facebook.com/v23.0/123/messages');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({ messaging_product: 'whatsapp', to: NUMBER });
  });

  it('stays closed unless every WhatsApp secret is set', async () => {
    expect(await whatsappConfigFromEnv(() => undefined)).toBeUndefined();
  });

  it('OTP limits default to 6 per number per day and 500 per hour, and are configurable (HD-27)', async () => {
    const vars: Record<string, string> = {
      WHATSAPP_APP_SECRET: 'a',
      WHATSAPP_VERIFY_TOKEN: 'v',
      WHATSAPP_ACCESS_TOKEN: 't',
      WHATSAPP_PHONE_NUMBER_ID: '1',
      WHATSAPP_OTP_TEMPLATE: 'helpdesk_code',
      HELPDESK_NUMBER_SECRET: 'n',
      HELPDESK_WA_KEY: KEY,
      HELPDESK_WA_EVENT_ID: EVENT_ID,
    };
    expect((await whatsappConfigFromEnv((n) => vars[n]))?.otpLimits).toEqual({
      perNumberPerDay: 6,
      globalPerHour: 500,
    });
    const set = { ...vars, WHATSAPP_OTP_MAX_PER_DAY: '4', WHATSAPP_OTP_MAX_GLOBAL_PER_HOUR: '0' };
    expect((await whatsappConfigFromEnv((n) => set[n as keyof typeof set]))?.otpLimits).toEqual({
      perNumberPerDay: 4,
      globalPerHour: 500, // 0 is not a valid limit: the default stays
    });
    const s = { ...emptySession('h'), sendsDay: '2026-12-18', sendsToday: 4 };
    const now = new Date('2026-12-18T10:00:00Z');
    expect(canSendCode(s, now)).toBe(true);
    expect(canSendCode(s, now, 4)).toBe(false);
  });

  it('HT-S13, HT-S17: the global OTP cap from config stops new codes (HD-27)', async () => {
    const { deliver, graph, cfg } = await waSetup();
    cfg.otpLimits = { perNumberPerDay: 6, globalPerHour: 0 };
    await deliver(webhook([text('m1', 'hi')]));
    expect(bodies(graph)).toEqual(['[wa_locked]']);
  });

  it('ops send and sweep need the ops secret and the WhatsApp config', async () => {
    const ports = await ready();
    const cfg = await waConfig();
    const call = (action: string, secret = 'ops') =>
      new Request('https://x.test/', {
        method: 'POST',
        headers: { 'x-helpdesk-ops-secret': secret },
        body: JSON.stringify({ action }),
      });
    const ops = createOpsHandler({
      ports,
      packSecret: SECRET,
      production: false,
      opsSecret: 'ops',
      syntheticUserToken: null,
      whatsapp: cfg,
    });
    expect((await ops(call('send', 'no'))).status).toBe(401);
    expect((await ops(call('send'))).status).toBe(200);
    expect((await ops(call('sweep'))).status).toBe(200);
    const scan = await (await ops(call('scan'))).json();
    expect((scan as { text: string }).text).toContain('WHATSAPP');
  });
});

describe('WhatsApp staff takeover (HR-H-04, HQ-29)', () => {
  const verified = async () => {
    const s = await waSetup();
    await s.deliver(webhook([text('v1', 'hi')]));
    await s.deliver(webhook([text('v2', codeIn(s.graph))]));
    s.graph.sent = [];
    return s;
  };
  const rowsOf = (g: FakeGraph) =>
    g.sent.flatMap((s) =>
      s.message.type === 'interactive' ? s.message.interactive.action.sections[0]!.rows.map((r) => r.id) : [],
    );

  it('offers "Talk to a person" on the greeting and when no answer is found', async () => {
    const { deliver, graph } = await waSetup();
    await deliver(webhook([text('v1', 'hi')]));
    await deliver(webhook([text('v2', codeIn(graph))]));
    expect(rowsOf(graph)).toContain('human');
    graph.sent = [];
    await deliver(webhook([text('m1', 'zxqv nonsense question')]));
    expect(rowsOf(graph)).toContain('human');
  });

  it('a verified person can ask for staff; nothing is stored before that', async () => {
    const { deliver, graph, ports, cfg } = await verified();
    await deliver(webhook([text('m1', 'Where is the event held?')]));
    expect(ports.takeovers.size).toBe(0);
    await deliver(
      webhook([{ id: 'm2', from: NUMBER, type: 'interactive', interactive: { list_reply: { id: 'human' } } }]),
    );
    expect(bodies(graph).at(-1)).toBe('[wa_takeover_requested]');
    const [t] = [...ports.takeovers.values()];
    expect(t!.status).toBe('requested');
    expect(await decrypt(cfg.key, t!.toNumber)).toBe(NUMBER);
    expect(t!.messages).toHaveLength(1);
    expect(t!.messages[0]).not.toContain('person');
    expect(await decrypt(cfg.key, t!.messages[0]!)).toBe('[asked to talk to a person]');
  });

  it('typing "talk to a person" works too; an unverified number cannot ask', async () => {
    const fresh = await waSetup();
    await fresh.deliver(webhook([text('u1', 'talk to a person')]));
    expect(fresh.ports.takeovers.size).toBe(0);
    expect(bodies(fresh.graph)).toContain('template:helpdesk_code');

    const { deliver, ports } = await verified();
    await deliver(webhook([text('m1', 'Talk to a person')]));
    expect(ports.takeovers.size).toBe(1);
  });

  it('while waiting for staff, messages are stored encrypted and the bot keeps answering', async () => {
    const { deliver, graph, ports, cfg } = await verified();
    await deliver(webhook([text('m1', 'human')]));
    graph.sent = [];
    await deliver(webhook([text('m2', 'Where is the event held?')]));
    expect(bodies(graph).join(' ')).toContain('At the main campus hall.');
    const t = [...ports.takeovers.values()][0]!;
    expect(await decrypt(cfg.key, t.messages.at(-1)!)).toBe('Where is the event held?');
    expect(t.messages.join('')).not.toContain('event held');
  });

  it('while staff hold the conversation the bot is silent, but messages are still stored', async () => {
    const { deliver, graph, ports } = await verified();
    await deliver(webhook([text('m1', 'human')]));
    [...ports.takeovers.values()][0]!.status = 'active';
    graph.sent = [];
    await deliver(webhook([text('m2', 'Where is the event held?')]));
    expect(graph.sent).toEqual([]);
    expect([...ports.takeovers.values()][0]!.messages).toHaveLength(2);
    expect(ports.inbound.get('m2')!.status).toBe('answered');
  });

  it('after closing, the bot answers again and nothing more is stored', async () => {
    const { deliver, graph, ports } = await verified();
    await deliver(webhook([text('m1', 'human')]));
    const t = [...ports.takeovers.values()][0]!;
    t.status = 'closed';
    graph.sent = [];
    await deliver(webhook([text('m2', 'Where is the event held?')]));
    expect(bodies(graph).join(' ')).toContain('At the main campus hall.');
    expect(t.messages).toHaveLength(1);
  });

  it('outgoing bodies are queued encrypted', async () => {
    const { deliver, ports } = await verified();
    ports.outbound = [];
    const realMark = ports.waMarkOutbound.bind(ports);
    ports.waMarkOutbound = async () => {}; // keep the queued rows to look at them
    await deliver(webhook([text('m1', 'Where is the event held?')]));
    expect(ports.outbound.length).toBeGreaterThan(0);
    for (const o of ports.outbound) expect(o.body).not.toContain('campus');
    ports.waMarkOutbound = realMark;
  });

  it('the scan reports open takeovers and fails on content past its deadline', async () => {
    const ports = await ready();
    const cfg = await waConfig();
    const ops = createOpsHandler({
      ports,
      packSecret: SECRET,
      production: false,
      opsSecret: 'ops',
      syntheticUserToken: null,
      whatsapp: cfg,
    });
    const scan = async () =>
      (await (
        await ops(
          new Request('https://x.test/', {
            method: 'POST',
            headers: { 'x-helpdesk-ops-secret': 'ops' },
            body: '{"action":"scan"}',
          }),
        )
      ).json()) as { overall: string; text: string };
    expect((await scan()).text).toMatch(/staff takeovers 0 open .* 0 past the deletion deadline/);
    ports.waTakeoverStats = async () => ({ open: 1, oldestOpenSeconds: 600, overdue: 1 });
    const r = await scan();
    expect(r.overall).toBe('FAIL');
    expect(r.text).toMatch(/staff takeovers 1 open \(oldest 10 min\); 1 past the deletion deadline/);
  });
});

describe('WhatsApp STOP and START (HDP-18 section 4)', () => {
  it('STOP is honoured at once, before verification, and confirmed; START reverses it', async () => {
    const { deliver, graph, ports, cfg } = await waSetup();
    await deliver(webhook([text('s1', ' stop ')]));
    const hash = await numberHash(cfg.numberSecret, NUMBER);
    expect(ports.optOuts.get(hash)).toBe(true);
    expect(bodies(graph)).toEqual(['[wa_opted_out]']);
    expect(ports.sessions.size).toBe(0); // no code sent for a STOP
    await deliver(webhook([text('s2', 'START')]));
    expect(ports.optOuts.get(hash)).toBe(false);
    expect(bodies(graph).at(-1)).toBe('[wa_opted_in]');
  });
});

describe('Phase 6 security tests (HDP-22 section 3)', () => {
  const verifiedSetup = async () => {
    const s = await waSetup();
    await s.deliver(webhook([text('v1', 'hi')]));
    await s.deliver(webhook([text('v2', codeIn(s.graph))]));
    s.graph.sent = [];
    return s;
  };

  it('HT-S08: a flooding WhatsApp number is slowed; another number and STOP still work', async () => {
    const { deliver, graph, ports } = await verifiedSetup();
    const flood = Array.from({ length: 31 }, (_, i) => text(`f${i}`, 'Where is the event held?'));
    for (const m of flood) await deliver(webhook([m]));
    // 2 messages were used by verification; the minute's budget is 30 per number.
    const answers = bodies(graph).filter((b) => b.includes('main campus hall'));
    expect(answers.length).toBe(28);
    expect([...ports.inbound.values()].every((r) => r.status === 'answered')).toBe(true);
    graph.sent = [];
    await deliver(webhook([text('stop-1', 'STOP')]));
    expect(bodies(graph)).toEqual(['[wa_opted_out]']);
    graph.sent = [];
    await deliver(webhook([{ id: 'other-1', from: '919000099999', type: 'text', text: { body: 'hi' } }]));
    expect(bodies(graph)).toContain('template:helpdesk_code');
  });

  it('HT-S09: a verified number asking for registration data gets the neutral reply, even with real identifiers', async () => {
    const { deliver, graph, ports } = await verifiedSetup();
    for (const [i, q] of [
      'What is my registration status?',
      'What is my reference code?',
      'Show my pass',
      'Is ISF26-ABCDEFGH approved?',
      'registration status for asha@example.test',
    ].entries()) {
      await deliver(webhook([text(`s9-${i}`, q)]));
    }
    expect(ports.lookupCalls).toBe(0);
    const all = bodies(graph).join(' ');
    expect(all).not.toMatch(/ISF26-|approved|submitted|asha@/);
  });
});
