import { IDEMPOTENCY_TTL_DAYS } from '@isf/shared';
import { db, one, type Sql } from './db';

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const idempotencyKey = (uid: string, operation: string, operationId: string): Promise<string> =>
  sha256Hex(`${uid}:${operation}:${operationId}`);

/**
 * Run `work` in a transaction exactly once per (caller, operation,
 * operationId). The key row is claimed first, so a concurrent retry waits for
 * the first attempt and then gets its stored result instead of writing twice
 * (§7.3, §12.3). Without an operationId it is a plain transaction.
 */
export async function runOnce<T extends object>(
  uid: string,
  operation: string,
  operationId: string | undefined,
  work: (tx: Sql) => Promise<T>,
): Promise<T & { replayed?: boolean }> {
  if (!operationId) return db().transaction(work);
  const key = await idempotencyKey(uid, operation, operationId);
  return db().transaction(async (tx) => {
    const claimed = await tx.query(
      `insert into public.idempotency_keys (key, operation, uid, expires_at)
       values ($1, $2, $3, now() + make_interval(days => $4::int))
       on conflict (key) do nothing returning key`,
      [key, operation, uid, IDEMPOTENCY_TTL_DAYS],
    );
    if (claimed.length === 0) {
      const existing = await one<{ result: T | null }>(
        tx,
        `select result from public.idempotency_keys where key = $1`,
        [key],
      );
      return { ...((existing?.result ?? {}) as T), replayed: true };
    }
    const result = await work(tx);
    await tx.query(`update public.idempotency_keys set result = $2::jsonb where key = $1`, [
      key,
      JSON.stringify(result),
    ]);
    return result;
  });
}

/** Stored result of a long-running operation (imports run row by row, outside one transaction). */
export async function readReplay<T>(key: string): Promise<T | null> {
  const row = await one<{ result: T | null }>(
    db(),
    `select result from public.idempotency_keys where key = $1 and result is not null`,
    [key],
  );
  return row?.result ?? null;
}

export async function storeReplay(key: string, operation: string, uid: string, result: object): Promise<void> {
  await db().query(
    `insert into public.idempotency_keys (key, operation, uid, result, expires_at)
     values ($1, $2, $3, $4::jsonb, now() + make_interval(days => $5::int))
     on conflict (key) do update set result = excluded.result`,
    [key, operation, uid, JSON.stringify(result), IDEMPOTENCY_TTL_DAYS],
  );
}
