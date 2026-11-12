import type { Actor } from '@isf/shared';
import { db, type Sql } from './db';
import { logError } from './log';
import { currentTraceId } from './trace';

type AuditDetails = Record<string, string | number | boolean | null>;

interface AuditEntry {
  actor: Pick<Actor, 'uid' | 'role'> | { uid: string; role: 'system' | 'integration' };
  action: string;
  entityType: string;
  entityId: string;
  result?: 'success' | 'denied' | 'error';
  details?: AuditDetails;
  correlationId?: string | null;
}

const SENSITIVE_KEY = /token|password|secret|key|email|phone/i;

/** Keep audit payloads small and free of secrets or contact data (§13.4). */
export function sanitizeDetails(details: AuditDetails = {}): AuditDetails {
  const out: AuditDetails = {};
  for (const [k, v] of Object.entries(details).slice(0, 20)) {
    if (SENSITIVE_KEY.test(k)) continue;
    out[k] = typeof v === 'string' ? v.slice(0, 300) : v;
  }
  return out;
}

const INSERT = `insert into public.audit_logs (actor_uid, actor_role, action, entity_type, entity_id, result, correlation_id, details)
  values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`;

const params = (e: AuditEntry) => [
  e.actor.uid,
  e.actor.role,
  e.action,
  e.entityType,
  e.entityId,
  e.result ?? 'success',
  e.correlationId ?? currentTraceId() ?? null,
  JSON.stringify(sanitizeDetails(e.details)),
];

/** Append an audit record inside the same transaction as the change. */
export async function auditInTransaction(tx: Sql, entry: AuditEntry): Promise<void> {
  await tx.query(INSERT, params(entry));
}

/** Append an audit record outside a transaction (denials, post-commit steps). */
export async function auditNow(entry: AuditEntry): Promise<void> {
  try {
    await db().query(INSERT, params(entry));
  } catch (error) {
    logError('audit write failed', { action: entry.action, entityType: entry.entityType, error });
  }
}
