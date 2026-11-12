/**
 * S1 intake for the app channel (HDP-09 section 2, HDP-17 G-IN-01, G-IN-02). Validates the request
 * shape, enforces the 1,000-character limit, strips control characters and applies a per-identity
 * rate limit. The token is passed on unverified; S2 verifies it. The website and WhatsApp adapters
 * arrive with phase 4.
 */
import { z } from 'zod';
import { LIMITS } from '../../config';
import { stripControl } from '../../text';
import { FEEDBACK_REASONS, type HelpdeskRequest } from '../../types';

const eventId = z.string().regex(/^[a-z0-9_-]{1,64}$/);
const ref = z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/);

const body = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), eventId }),
  z.object({
    type: z.literal('ask'),
    eventId,
    message: z.string().min(1),
    misses: z.number().int().min(0).max(50).default(0),
  }),
  z.object({ type: z.literal('choose'), eventId, answerId: ref, misses: z.number().int().min(0).max(50).default(0) }),
  z.object({
    type: z.literal('handover'),
    eventId,
    description: z.string().default(''),
    confirm: z.boolean().default(false),
    operationId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
  }),
  // Fixed reasons only, never free text (HR-F-01, D-017b).
  z.object({ type: z.literal('feedback'), eventId, answerId: ref, reason: z.enum(FEEDBACK_REASONS) }),
]);

export type Intake = { ok: true; request: HelpdeskRequest } | { ok: false; status: number; code: string };

export function parseAppRequest(json: unknown, token: string | null, traceId: string): Intake {
  const parsed = body.safeParse(json);
  if (!parsed.success) return { ok: false, status: 400, code: 'BAD_REQUEST' };
  const b = parsed.data;
  const common = { traceId, channel: 'app' as const, eventId: b.eventId, token };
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
    case 'handover': {
      const description = stripControl(b.description);
      if (description.length > LIMITS.maxMessageChars) return { ok: false, status: 413, code: 'TOO_LONG' };
      if (b.confirm && (description.length < 5 || !b.operationId))
        return { ok: false, status: 400, code: 'BAD_REQUEST' };
      return {
        ok: true,
        request: {
          ...common,
          action: { type: 'handover', description, confirm: b.confirm, operationId: b.operationId },
          misses: 0,
        },
      };
    }
    case 'feedback':
      return {
        ok: true,
        request: { ...common, action: { type: 'feedback', answerId: b.answerId, reason: b.reason }, misses: 0 },
      };
  }
}

/**
 * Per-worker sliding-minute rate limit (G-IN-02). Repeated requests are slowed, never penalised.
 * shortcut: counts are per Edge worker, not global; the website and WhatsApp channels add
 * helpdesk.rate_buckets in phase 4, and load tests (HT-L1) decide whether the app needs it too.
 */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly perMinute: number = LIMITS.ratePerMinute,
    private readonly clock: () => number = Date.now,
  ) {}

  allow(key: string): boolean {
    const now = this.clock();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= this.perMinute) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 50_000) this.hits.clear(); // bounded memory under a flood
    return true;
  }
}
