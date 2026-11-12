import { importApiBody, type ImportResponse } from '@isf/shared';
import { auditNow } from '../core/audit';
import { idempotencyKey, readReplay, storeReplay } from '../core/idempotency';
import { logError } from '../core/log';
import { clientAddress, FailureLimiter } from '../core/rateLimit';
import { secretMatches } from '../core/secrets';
import { runImport } from './importer';

/** Wrong-key attempts one client may make per window before getting 429. */
const DENIAL_LIMIT = 10;
const DENIAL_WINDOW_MS = 60_000;
/** Denials are counted, and written to the audit log at most once per period. */
const DENIAL_AUDIT_EVERY_MS = 60_000;

/** Per-instance brake on wrong API keys: rate limit plus batched audit of denials. */
interface ImportGuard {
  limiter: FailureLimiter;
  now: () => number;
  lastAuditAt: number | null;
  deniedSinceAudit: number;
}

export function createImportGuard(now: () => number = Date.now): ImportGuard {
  return {
    limiter: new FailureLimiter({ limit: DENIAL_LIMIT, windowMs: DENIAL_WINDOW_MS, now }),
    now,
    lastAuditAt: null,
    deniedSinceAudit: 0,
  };
}

const defaultGuard = createImportGuard();

/**
 * One audit row summarises the denials since the last one, so a flood of bad
 * keys cannot fill the audit log (or the admins' live audit view).
 */
async function recordDenial(guard: ImportGuard, client: string): Promise<void> {
  guard.limiter.recordFailure(client);
  guard.deniedSinceAudit += 1;
  const now = guard.now();
  if (guard.lastAuditAt !== null && now - guard.lastAuditAt < DENIAL_AUDIT_EVERY_MS) return;
  const attempts = guard.deniedSinceAudit;
  guard.lastAuditAt = now;
  guard.deniedSinceAudit = 0;
  await auditNow({
    actor: { uid: 'integration', role: 'integration' },
    action: 'registration.import',
    entityType: 'integrationJob',
    entityId: 'api',
    result: 'denied',
    details: { attempts },
  });
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/**
 * POST /functions/v1/import-api — authorised registration sync for a future
 * website integration (docs: README "Registration import API"). Requires the
 * `x-api-key` header; supports `Idempotency-Key` for safe retries. Records
 * are deduplicated by `sourceSystem` + `sourceRecordId`. A client that sends
 * DENIAL_LIMIT wrong keys within a minute gets 429 until the minute passes.
 */
export async function handleImportRequest(
  req: Request,
  expectedKey: string,
  guard: ImportGuard = defaultGuard,
): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' }, { allow: 'POST' });
  const client = clientAddress(req);
  if (guard.limiter.isBlocked(client)) {
    return json(
      429,
      { error: 'Too many failed attempts. Try again later.' },
      { 'retry-after': String(guard.limiter.retryAfterSeconds(client)) },
    );
  }
  if (!(await secretMatches(req.headers.get('x-api-key'), expectedKey))) {
    await recordDenial(guard, client);
    return json(401, { error: 'Invalid or missing API key.' });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'body: expected JSON' });
  }
  const parsed = importApiBody.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json(400, { error: `${issue?.path.join('.') || 'body'}: ${issue?.message ?? 'invalid'}` });
  }
  const idemHeader = req.headers.get('idempotency-key');
  const key = idemHeader ? await idempotencyKey('integration', 'importRegistrationsApi', idemHeader) : null;
  if (key) {
    const replay = await readReplay<ImportResponse>(key);
    if (replay) return json(200, { ...replay, replayed: true });
  }
  try {
    const result = await runImport({
      channel: 'api',
      sourceSystem: parsed.data.sourceSystem,
      records: parsed.data.records,
      actor: { uid: 'integration', role: 'integration' },
      firstRowNumber: 0,
    });
    if (key) await storeReplay(key, 'importRegistrationsApi', 'integration', result);
    return json(200, result);
  } catch (error) {
    logError('importRegistrationsApi failed', { error });
    return json(500, { error: 'Import failed; retry with the same Idempotency-Key.' });
  }
}
