import type { Database, Sql } from '../core/db';

const JSON_OID = 114;
const JSONB_OID = 3802;

/**
 * postgres.js type override for json and jsonb parameters. By default postgres.js JSON-encodes every
 * json/jsonb parameter, so a value the handlers already encoded with JSON.stringify was stored as a
 * JSON *string* instead of an object (and a retried operation replayed garbage). With this, an
 * already-encoded string is sent as is and anything else is encoded once, which is also how PGlite
 * (the test database) behaves. Pass to every client: `postgres(url, { ..., types: postgresTypes })`.
 */
export const postgresTypes = {
  jsonText: {
    to: JSONB_OID,
    from: [JSON_OID, JSONB_OID],
    serialize: (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value)),
    parse: (raw: string): unknown => JSON.parse(raw),
  },
};

/** The subset of a postgres.js client the adapter uses. */
interface PostgresLike {
  unsafe(text: string, params?: unknown[]): PromiseLike<unknown>;
}
interface PostgresClient extends PostgresLike {
  begin<T>(work: (tx: PostgresLike) => Promise<T>): PromiseLike<T>;
}

const wrap = (client: PostgresLike): Sql => ({
  async query<T>(text: string, params: readonly unknown[] = []) {
    return (await client.unsafe(text, [...params])) as T[];
  },
});

/**
 * Bind the handlers to postgres.js (Edge Function, connecting with
 * SUPABASE_DB_URL as the database owner). Parameters are always passed
 * separately from the SQL text — nothing is interpolated.
 */
export function postgresDatabase(client: PostgresClient): Database {
  return {
    ...wrap(client),
    transaction: <T>(work: (tx: Sql) => Promise<T>) => Promise.resolve(client.begin((tx) => work(wrap(tx)))),
  };
}
