/**
 * S1 intake for the website (HDP-09 section 3, HD-08, HQ-15: hosted help page with Cloudflare
 * Turnstile). No sign-in: the page passes a bot check once and gets a short-lived anonymous token
 * (30 minutes, audience "public", one event, bound to the page's origin, signed with
 * HELPDESK_SESSION_SECRET). Every later request must come from that origin with that token.
 * Public answers only; no help requests; no message text stored.
 */
import { z } from 'zod';
import { LIMITS } from '../../config';
import { hmacSha256Hex, safeEqual } from '../../pack/crypto';
import { stripControl } from '../../text';
import { FEEDBACK_REASONS, type HelpdeskRequest } from '../../types';

export const WEBSITE_SESSION_MS = 30 * 60_000;

const b64url = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64url = (s: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

export interface WebsiteSession {
  sid: string;
  eventId: string;
  origin: string;
  exp: number;
}

export async function issueSession(
  secret: string,
  eventId: string,
  origin: string,
  now = Date.now(),
): Promise<{ token: string; expiresAt: string }> {
  const payload: WebsiteSession = { sid: crypto.randomUUID(), eventId, origin, exp: now + WEBSITE_SESSION_MS };
  const body = b64url(JSON.stringify(payload));
  return { token: `${body}.${await hmacSha256Hex(secret, body)}`, expiresAt: new Date(payload.exp).toISOString() };
}

/** The session if the token is genuine, unexpired, for this event and used from its own origin (HT-S07, HT-S16). */
export async function verifySession(
  secret: string,
  token: string,
  origin: string,
  eventId: string,
  now = Date.now(),
): Promise<WebsiteSession | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig || !safeEqual(await hmacSha256Hex(secret, body), sig)) return null;
  let s: WebsiteSession;
  try {
    s = JSON.parse(fromB64url(body)) as WebsiteSession;
  } catch {
    return null;
  }
  if (typeof s.exp !== 'number' || s.exp <= now || s.origin !== origin || s.eventId !== eventId) return null;
  return s;
}

/** Exact origin match against the allow-list (scheme, host and port); no wildcards. */
export const originAllowed = (origin: string | null, allowed: readonly string[]): origin is string =>
  !!origin && allowed.includes(origin);

export type BotCheck = (token: string, remoteIp: string | null) => Promise<{ ok: boolean; hostname: string | null }>;

/** Cloudflare Turnstile server-side check (POST /turnstile/v0/siteverify). */
export function turnstileBotCheck(secret: string, f: typeof fetch = fetch): BotCheck {
  return async (token, remoteIp) => {
    if (!token || token.length > 2048) return { ok: false, hostname: null };
    try {
      const res = await f('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret, response: token, ...(remoteIp ? { remoteip: remoteIp } : {}) }),
        signal: AbortSignal.timeout(3000),
      });
      const r = (await res.json()) as { success?: boolean; hostname?: string };
      return { ok: r.success === true, hostname: r.hostname ?? null };
    } catch {
      return { ok: false, hostname: null };
    }
  };
}

const eventId = z.string().regex(/^[a-z0-9_-]{1,64}$/);
const ref = z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/);
const misses = z.number().int().min(0).max(50).default(0);

/** Website requests: no help requests (D-013e); fixed feedback reasons only. */
const body = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), eventId }),
  z.object({ type: z.literal('ask'), eventId, message: z.string().min(1), misses }),
  z.object({ type: z.literal('choose'), eventId, answerId: ref, misses }),
  z.object({ type: z.literal('feedback'), eventId, answerId: ref, reason: z.enum(FEEDBACK_REASONS) }),
]);

export const sessionRequest = z.object({ type: z.literal('session'), eventId, botToken: z.string().min(1).max(2048) });

export type WebsiteIntake = { ok: true; request: HelpdeskRequest } | { ok: false; status: number; code: string };

export function parseWebsiteRequest(json: unknown, traceId: string): WebsiteIntake {
  const parsed = body.safeParse(json);
  if (!parsed.success) return { ok: false, status: 400, code: 'BAD_REQUEST' };
  const b = parsed.data;
  const common = { traceId, channel: 'website' as const, eventId: b.eventId, token: null };
  switch (b.type) {
    case 'start':
      return { ok: true, request: { ...common, action: { type: 'start' }, misses: 0 } };
    case 'ask': {
      const text = stripControl(b.message);
      if (text.length > LIMITS.maxMessageChars) return { ok: false, status: 413, code: 'TOO_LONG' };
      if (!text) return { ok: false, status: 400, code: 'BAD_REQUEST' };
      return { ok: true, request: { ...common, action: { type: 'ask', text }, misses: b.misses } };
    }
    case 'choose':
      return { ok: true, request: { ...common, action: { type: 'choose', answerId: b.answerId }, misses: b.misses } };
    case 'feedback':
      return {
        ok: true,
        request: { ...common, action: { type: 'feedback', answerId: b.answerId, reason: b.reason }, misses: 0 },
      };
  }
}
