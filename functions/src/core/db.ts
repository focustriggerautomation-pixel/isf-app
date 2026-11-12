/**
 * Minimal database interface the handlers use. Production binds it to
 * postgres.js inside the Edge Function (connecting as the database owner,
 * so RLS does not apply — every permission check is explicit in the
 * handlers, exactly as with the Admin SDK before); tests bind it to PGlite.
 */
export type Row = Record<string, unknown>;

export interface Sql {
  query<T = Row>(text: string, params?: readonly unknown[]): Promise<T[]>;
}

export interface Database extends Sql {
  /** Run `work` in one transaction: everything commits or nothing does. */
  transaction<T>(work: (tx: Sql) => Promise<T>): Promise<T>;
}

let current: Database | null = null;

export function setDatabase(database: Database): void {
  current = database;
}

export function db(): Database {
  if (!current) throw new Error('Database is not configured');
  return current;
}

/** First row or null. */
export async function one<T = Row>(sql: Sql, text: string, params?: readonly unknown[]): Promise<T | null> {
  const rows = await sql.query<T>(text, params);
  return rows[0] ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids from clients are checked before a `::uuid` cast, so a malformed id reads as "not found". */
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
