/**
 * Pack validation, stages P1 to P5 (HDP-06 section 7). P6 (golden questions) needs the engine and
 * lives in ops/activate.ts; P7 (activation) is an ops action. Workers re-run P1, P3 and P4 on every
 * download so a file changed in Storage after activation is never used (HT-S10).
 */
import {
  PACK_MAX_BYTES,
  packEnvelope,
  packRuleViolations,
  packSigningInput,
  type PackEnvelope,
  type PackScope,
} from '@isf/shared/src/helpdesk/pack';
import { hmacSha256Hex, safeEqual, sha256Hex } from './crypto';

export type PackCode =
  | 'PACK_HMAC_INVALID'
  | 'PACK_NOT_NEWER'
  | 'PACK_TOO_LARGE'
  | 'PACK_SCHEMA_INVALID'
  | 'PACK_RULES_FAILED'
  | 'PACK_GOLDEN_FAILED'
  | 'PACK_WRONG_EVENT';

export type PackCheck = { ok: true; pack: PackEnvelope } | { ok: false; stage: string; code: PackCode; detail: string };

const fail = (stage: string, code: PackCode, detail: string): PackCheck => ({ ok: false, stage, code, detail });

/** The body exactly as written, so the hash covers the same bytes the builder hashed. */
function bodyBytes(raw: string): string | null {
  const at = raw.indexOf(',"body":');
  return at < 0 || !raw.endsWith('}') ? null : raw.slice(at + ',"body":'.length, -1);
}

export interface ValidateOptions {
  secret: string;
  eventId: string;
  /** P2: the version must be newer than this (activation only). */
  activeVersion?: number | null;
  /** P5: production packs need contacts, the safety route and all wording. */
  production?: boolean;
  /** P5 runs at activation; workers skip it. */
  rules?: boolean;
  /** `public`: the public-only copy from the static host (HT-O04). Default `full`. */
  scope?: PackScope;
}

export async function validatePack(raw: string, opts: ValidateOptions): Promise<PackCheck> {
  const bytes = new TextEncoder().encode(raw).length;
  if (bytes > PACK_MAX_BYTES) return fail('P3', 'PACK_TOO_LARGE', `${bytes} bytes`);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail('P4', 'PACK_SCHEMA_INVALID', 'not JSON');
  }
  const head = json as Partial<Record<string, unknown>>;
  if (typeof head.contentHash !== 'string' || typeof head.hmac !== 'string') {
    return fail('P1', 'PACK_HMAC_INVALID', 'missing signature');
  }
  // P1 before trusting anything else in the file.
  const expected = `hmac-sha256:${await hmacSha256Hex(
    opts.secret,
    packSigningInput(String(head.eventId), Number(head.packVersion), head.contentHash, opts.scope ?? 'full'),
  )}`;
  if (!safeEqual(expected, head.hmac)) return fail('P1', 'PACK_HMAC_INVALID', 'signature does not match');
  if (head.eventId !== opts.eventId) return fail('P1', 'PACK_WRONG_EVENT', `file is for ${String(head.eventId)}`);
  if (opts.activeVersion != null && Number(head.packVersion) <= opts.activeVersion) {
    return fail('P2', 'PACK_NOT_NEWER', `v${String(head.packVersion)} is not newer than v${opts.activeVersion}`);
  }
  const body = bodyBytes(raw);
  if (body === null || `sha256:${await sha256Hex(body)}` !== head.contentHash) {
    return fail('P3', 'PACK_HMAC_INVALID', 'content hash does not match the body');
  }
  const parsed = packEnvelope.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 20).map((i) => `${i.path.join('.')}: ${i.message}`);
    return fail('P4', 'PACK_SCHEMA_INVALID', issues.join('; '));
  }
  if (opts.rules) {
    const violations = packRuleViolations(parsed.data.body, { production: !!opts.production });
    if (violations.length) return fail('P5', 'PACK_RULES_FAILED', violations.join('; '));
  }
  return { ok: true, pack: parsed.data };
}
