/**
 * HTTP entry points of the Help Desk Edge Functions (HDP-05):
 * - `helpdesk`: app chat (POST, the user's access token in Authorization; native, or the web build
 *   from an allowed app origin) and the website's public path (a bot-checked anonymous session in
 *   `x-helpdesk-session`, allowed origins only). CORS only for allowed origins.
 * - `helpdesk-ops`: health (no secret, minimal), and scan / activate / flush (HELPDESK_OPS_SECRET).
 * Users never see a raw error: every failure is a JSON reply with a trace ID (OS-21, HDP-11).
 */
import { LIMITS } from '../config';
import { LookupBreaker } from '../engine/s08-lookup';
import { handle, type EngineDeps } from '../engine/pipeline';
import { wording } from '../engine/s12-delivery/wording';
import { parseAppRequest, RateLimiter } from '../adapters/app';
import {
  issueSession,
  originAllowed,
  parseWebsiteRequest,
  sessionRequest,
  verifySession,
  type BotCheck,
} from '../adapters/website';
import {
  followCurrentEvent,
  processInbound,
  sendQueued,
  storeIncoming,
  sweep,
  type WhatsAppConfig,
} from '../adapters/whatsapp/worker';
import { parseWebhook, signatureValid } from '../adapters/whatsapp/meta';
import { activateReady } from '../ops/activate';
import { Counters } from '../ops/counters';
import { formatScan, runScan } from '../ops/scan';
import { PackCache, type FallbackPackReader } from '../pack/cache';
import { ModeCache } from '../pack/mode';
import { safeEqual, sha256Hex } from '../pack/crypto';
import type { OpsPorts } from '../types';

export interface HelpdeskRuntime {
  ports: OpsPorts;
  /** HELPDESK_PACK_SECRET: the same key the pack builder signs with. */
  packSecret: string;
  production: boolean;
  /** Keeps the worker alive for work after the response (EdgeRuntime.waitUntil). */
  background?: (work: Promise<unknown>) => void;
  log?: (message: string) => void;
  /** Website channel (HQ-15); absent means the public path is closed. */
  website?: WebsiteConfig;
  /** HELPDESK_APP_ORIGINS: exact origins of the app's web build (HQ-30); app channel with the user's token. */
  appOrigins?: string[];
  /** HELPDESK_FALLBACK_PACK_URL (HT-O04): public-only pack for a new worker while the database is down. */
  fallbackPack?: FallbackPackReader;
}

export interface WebsiteConfig {
  /** HELPDESK_ALLOWED_ORIGINS: exact origins of the hosted help page (and staging). */
  allowedOrigins: string[];
  /** HELPDESK_SESSION_SECRET: signs the anonymous website sessions. */
  sessionSecret: string;
  /** Cloudflare Turnstile (TURNSTILE_SECRET). */
  botCheck: BotCheck;
}

/** New website sessions per network source in 10 minutes (counted in the database, across workers). */
const SESSIONS_PER_SOURCE = 20;

/** A worker's long-lived state: pack cache, counters, breaker, limiter. */
export function createRuntime(rt: HelpdeskRuntime) {
  const log = rt.log ?? ((m: string) => console.error(m));
  const counters = new Counters(rt.ports, () => new Date(), log);
  const packs = new PackCache(
    rt.ports,
    rt.packSecret,
    (p) =>
      counters.fail({
        traceId: crypto.randomUUID(),
        eventId: p.eventId,
        channel: 'worker',
        stage: p.stage,
        code: p.code,
        packVersion: p.packVersion,
      }),
    Date.now,
    rt.fallbackPack,
  );
  const modes = new ModeCache(rt.ports);
  const deps: EngineDeps = {
    ports: rt.ports,
    packs,
    modes,
    counters,
    breaker: new LookupBreaker(),
    now: () => new Date(),
  };
  return { deps, counters, packs, limiter: new RateLimiter(), log };
}

const SAFE_TRACE_ID = /^[A-Za-z0-9._-]{8,64}$/;

const json = (status: number, body: unknown, traceId: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-trace-id': traceId, 'cache-control': 'no-store', ...extra },
  });

const SITE_HEADERS = ['content-type', 'x-helpdesk-session', 'x-trace-id'];
const APP_HEADERS = ['authorization', 'apikey', 'content-type', 'x-client-info', 'x-trace-id'];

/** CORS for an allowed browser origin only: that exact origin, never a wildcard (HDP-19 section 5). */
const cors = (origin: string, headers: string[] = SITE_HEADERS) => ({
  'access-control-allow-origin': origin,
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': [...new Set(headers)].join(', '),
  'access-control-expose-headers': 'x-trace-id',
  'access-control-max-age': '600',
  vary: 'Origin',
});

const sourceIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;

export function createHelpdeskHandler(rt: HelpdeskRuntime) {
  const state = createRuntime(rt);
  // Background bookkeeping must never break a reply (OS-21): any error here is logged and dropped.
  const flushLater = () => {
    try {
      if (!state.counters.due()) return;
      const work = state.counters.flush();
      if (rt.background) rt.background(work);
    } catch (error) {
      state.log(`helpdesk background flush not started: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const website = async (req: Request, body: unknown, traceId: string, origin: string): Promise<Response> => {
    const cfg = rt.website!;
    const headers = cors(origin);
    const refuse = (status: number, code: string) => {
      state.counters.count('-', 'S1', code, 'website');
      flushLater();
      return json(status, { traceId, outcome: 'error', code, text: wording(null, 'error') }, traceId, headers);
    };
    const ip = sourceIp(req);
    const session = sessionRequest.safeParse(body);
    if (session.success) {
      // One bot check per session, and a cap on new sessions per network source (HT-S08).
      const check = await cfg.botCheck(session.data.botToken, ip);
      if (!check.ok || check.hostname !== new URL(origin).hostname) return refuse(403, 'BOT_CHECK_FAILED');
      const source = `ws-src:${(await sha256Hex(ip ?? '?')).slice(0, 32)}`;
      const allowed = await rt.ports.rateHit(source, 600, SESSIONS_PER_SOURCE).catch(() => true);
      if (!allowed) return refuse(429, 'RATE_LIMITED');
      const issued = await issueSession(cfg.sessionSecret, session.data.eventId, origin);
      state.counters.count(session.data.eventId, 'S1', 'SESSION', 'website');
      flushLater();
      return json(200, { traceId, sessionToken: issued.token, expiresAt: issued.expiresAt }, traceId, headers);
    }
    const parsed = parseWebsiteRequest(body, traceId);
    if (!parsed.ok) return refuse(parsed.status, parsed.code);
    const s = await verifySession(
      cfg.sessionSecret,
      req.headers.get('x-helpdesk-session') ?? '',
      origin,
      parsed.request.eventId,
    );
    if (!s) return refuse(401, 'TOKEN_INVALID');
    // shortcut: per-session and per-source limits are per worker; HT-L1 and HT-S08 decide if they must be global.
    if (!state.limiter.allow(`ws:${s.sid}`) || !state.limiter.allow(`ws-ip:${ip ?? '?'}`)) {
      return refuse(429, 'RATE_LIMITED');
    }
    const reply = await handle(parsed.request, state.deps);
    state.counters.count(parsed.request.eventId, 'S1', 'PASS', 'website', reply.level);
    flushLater();
    return json(200, reply, traceId, headers);
  };

  return async (req: Request): Promise<Response> => {
    const sent = req.headers.get('x-trace-id') ?? '';
    const traceId = SAFE_TRACE_ID.test(sent) ? sent : crypto.randomUUID();
    // Routing by Origin: none = native app; an app origin with the user's token = the app on the web
    // (HQ-30, app channel); a help-page origin = the website channel. Any other browser origin is refused.
    const origin = req.headers.get('origin');
    const appOrigin = originAllowed(origin, rt.appOrigins ?? []);
    const siteOrigin = !!rt.website && originAllowed(origin, rt.website.allowedOrigins);
    const hasToken = /^Bearer\s+\S/i.test(req.headers.get('authorization') ?? '');
    const viaApp = origin === null || (appOrigin && (hasToken || !siteOrigin));
    const headers =
      origin === null ? {} : cors(origin, [...(appOrigin ? APP_HEADERS : []), ...(siteOrigin ? SITE_HEADERS : [])]);
    const refuse = (status: number, code: string) => {
      state.counters.count('-', 'S1', code, viaApp ? 'app' : 'website');
      flushLater();
      return json(status, { traceId, outcome: 'error', code, text: wording(null, 'error') }, traceId, headers);
    };
    if (origin !== null && !appOrigin && !siteOrigin) {
      state.counters.count('-', 'S1', 'ORIGIN_DENIED', 'website');
      flushLater();
      const body = { traceId, outcome: 'error', code: 'ORIGIN_DENIED', text: wording(null, 'error') };
      return json(403, body, traceId);
    }
    if (req.method === 'OPTIONS' && origin !== null) return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return refuse(405, 'METHOD');
    const raw = await req.text().catch(() => '');
    if (raw.length > LIMITS.maxMessageChars * 4) return refuse(413, 'TOO_LONG');
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return refuse(400, 'BAD_REQUEST');
    }
    if (!viaApp) return website(req, body, traceId, origin!);
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
    const key = token
      ? `t:${(await sha256Hex(token)).slice(0, 32)}`
      : `ip:${req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '?'}`;
    if (!state.limiter.allow(key)) return refuse(429, 'RATE_LIMITED');
    const intake = parseAppRequest(body, token, traceId);
    if (!intake.ok) return refuse(intake.status, intake.code);

    const reply = await handle(intake.request, state.deps);
    state.counters.count(intake.request.eventId, 'S1', 'PASS', 'app', reply.level);
    flushLater();
    return json(200, reply, traceId, headers);
  };
}

/**
 * `helpdesk-whatsapp`: Meta's webhook (HDP-09 section 4.2). GET answers the one-time verification;
 * POST checks the signature over the raw body, stores every message first (duplicates ignored),
 * replies 200 at once and answers in the background. If storing fails, it returns 500 so Meta
 * delivers again (FM-07).
 */
export function createWhatsAppHandler(rt: HelpdeskRuntime & { whatsapp: WhatsAppConfig }) {
  const state = createRuntime(rt);
  const configNow = followCurrentEvent(rt.whatsapp, rt.ports);
  const later = (work: Promise<unknown>) => {
    const safe = work.catch((error) =>
      state.log(`helpdesk-whatsapp background: ${error instanceof Error ? error.message : String(error)}`),
    );
    try {
      if (rt.background) rt.background(safe);
    } catch {
      // the promise keeps running either way; the sweeper covers a worker that stops
    }
  };

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    if (req.method === 'GET') {
      const ok =
        url.searchParams.get('hub.mode') === 'subscribe' &&
        safeEqual(url.searchParams.get('hub.verify_token') ?? '', rt.whatsapp.verifyToken) &&
        !!rt.whatsapp.verifyToken;
      return ok
        ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 })
        : new Response(null, { status: 403 });
    }
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    const traceId = crypto.randomUUID();
    const raw = await req.text().catch(() => '');
    if (!(await signatureValid(raw, req.headers.get('x-hub-signature-256'), rt.whatsapp.appSecret))) {
      // HT-S01: rejected, nothing stored.
      state.counters.fail({
        traceId,
        eventId: rt.whatsapp.eventId || '-',
        channel: 'whatsapp',
        stage: 'S1',
        code: 'SIG_INVALID',
        packVersion: null,
      });
      if (state.counters.due()) later(state.counters.flush());
      return new Response(null, { status: 401 });
    }
    let parsed;
    try {
      parsed = parseWebhook(JSON.parse(raw));
    } catch {
      return new Response(null, { status: 400 });
    }
    // One number serves the current event (R-07) unless HELPDESK_WA_EVENT_ID pins one.
    const cfg = await configNow();
    const deps = { ports: rt.ports, engine: state.deps, cfg };
    for (const s of parsed.statuses)
      state.counters.count(cfg.eventId, 'S12', `WA_STATUS_${s.toUpperCase()}`, 'whatsapp');
    let fresh;
    try {
      fresh = await storeIncoming(deps, parsed.messages, traceId);
    } catch {
      state.counters.fail({
        traceId,
        eventId: cfg.eventId,
        channel: 'whatsapp',
        stage: 'PL',
        code: 'DB_UNREACHABLE',
        packVersion: null,
      });
      return new Response(null, { status: 500 });
    }
    state.counters.count(cfg.eventId, 'S1', 'PASS', 'whatsapp');
    later(
      (async () => {
        for (const item of fresh) {
          if (await rt.ports.waClaimInbound(item.metaMessageId)) await processInbound(deps, item);
        }
        await sendQueued(deps, 20);
        if (state.counters.due()) await state.counters.flush();
      })(),
    );
    return new Response('ok', { status: 200 });
  };
}

export interface OpsConfig extends HelpdeskRuntime {
  /** HELPDESK_OPS_SECRET; scan, activate, flush, send and sweep need it in `x-helpdesk-ops-secret`. */
  opsSecret: string;
  syntheticUserToken: string | null;
  /** WhatsApp sender and sweeper; absent until the number exists (HQ-14). */
  whatsapp?: WhatsAppConfig;
}

export function createOpsHandler(cfg: OpsConfig) {
  const state = createRuntime(cfg);
  return async (req: Request): Promise<Response> => {
    const traceId = crypto.randomUUID();
    let action = new URL(req.url).searchParams.get('action') ?? '';
    if (req.method === 'POST') {
      try {
        action = String(((await req.json()) as { action?: unknown }).action ?? action);
      } catch {
        // an empty body is fine for health
      }
    }
    try {
      if (action === 'health' || action === '') {
        // Cheap and public: is the function up, and is an active file loaded? No details.
        const events = await cfg.ports.activeEvents().catch(() => null);
        if (events === null) return json(503, { ok: false, reason: 'database unreachable' }, traceId);
        const loaded = await Promise.all(
          events.map(async (e) => ({ eventId: e, packVersion: (await state.packs.get(e))?.packVersion ?? null })),
        );
        const ok = loaded.length > 0 && loaded.every((l) => l.packVersion !== null);
        return json(ok ? 200 : 503, { ok, events: loaded }, traceId);
      }
      if (!safeEqual(req.headers.get('x-helpdesk-ops-secret') ?? '', cfg.opsSecret) || !cfg.opsSecret) {
        return json(401, { ok: false }, traceId);
      }
      if (action === 'scan') {
        const report = await runScan(cfg.ports, {
          secret: cfg.packSecret,
          production: cfg.production,
          syntheticUserToken: cfg.syntheticUserToken,
          whatsappConfigured: !!cfg.whatsapp,
        });
        return json(200, { ...report, text: formatScan(report) }, traceId);
      }
      if (action === 'activate') {
        return json(
          200,
          { results: await activateReady(cfg.ports, { secret: cfg.packSecret, production: cfg.production }) },
          traceId,
        );
      }
      if (action === 'flush') {
        await state.counters.flush();
        return json(200, { ok: !state.counters.flushFailed }, traceId);
      }
      if ((action === 'send' || action === 'sweep') && cfg.whatsapp) {
        const deps = { ports: cfg.ports, engine: state.deps, cfg: await followCurrentEvent(cfg.whatsapp, cfg.ports)() };
        const result =
          action === 'send'
            ? await sendQueued(deps, 200)
            : { swept: await sweep(deps), ...(await sendQueued(deps, 200)) };
        await state.counters.flush();
        return json(200, { ok: true, ...result }, traceId);
      }
      return json(400, { ok: false, reason: 'unknown action' }, traceId);
    } catch (error) {
      (cfg.log ?? console.error)(
        `helpdesk-ops ${action} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return json(500, { ok: false, traceId }, traceId);
    }
  };
}
