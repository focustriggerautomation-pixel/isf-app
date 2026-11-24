/**
 * In-process Postgres (PGlite) with the real migrations from
 * supabase/migrations and small stand-ins for the parts of Supabase that are
 * not plain Postgres: the auth and storage schemas, the API roles, and the
 * default table grants. Lets the backend handlers and the RLS policies be
 * tested in CI without Docker.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { Database, Sql } from '../../src/core/db';

const MIGRATIONS_DIR = join(__dirname, '../../../supabase/migrations');

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  created_at timestamptz not null default now()
);
-- Same lookup order as Supabase: the JSON claims, then the legacy setting.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
    nullif(current_setting('request.jwt.claim.sub', true), '')
  )::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', 'anon')
$$;

create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

-- As on hosted Supabase: rows in storage.objects may not be deleted with SQL (the files would be
-- orphaned); only the Storage API, which sets storage.allow_delete_query, may delete them.
create function storage.protect_delete() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('storage.allow_delete_query', true), 'false') != 'true' then
    raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
      using errcode = '42501';
  end if;
  return null;
end $$;
create trigger protect_objects_delete before delete on storage.objects
  for each statement execute function storage.protect_delete();

grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant execute on all functions in schema auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => join(MIGRATIONS_DIR, f));
}

export async function createTestDatabase(): Promise<PGlite> {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUBS);
  for (const file of migrationFiles()) await pg.exec(readFileSync(file, 'utf8'));
  return pg;
}

const sqlOf = (q: Pick<PGlite, 'query'>): Sql => ({
  query: async <T>(text: string, params: readonly unknown[] = []) => (await q.query<T>(text, params as unknown[])).rows,
});

/** The backend's Database interface over PGlite. */
export function pgliteDatabase(pg: PGlite): Database {
  return {
    ...sqlOf(pg),
    transaction: (work) => pg.transaction((tx) => work(sqlOf(tx))),
  };
}

/** Empty every application table (keeps the schema and stubs). */
export async function resetData(pg: PGlite): Promise<void> {
  const tables = await pg.query<{ t: string }>(
    `select format('%I.%I', schemaname, tablename) as t from pg_tables
     where schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects')`,
  );
  await pg.exec(`truncate ${tables.rows.map((r) => r.t).join(', ')}, auth.users restart identity cascade`);
  // Every test starts with one current event (R-07), as the events migration creates it.
  await pg.exec(`insert into public.events (id, name, organiser, host, schedule_from, start_date, end_date,
      pre_event_label, website_url, status, is_current)
    values ('startup-jathara-2026', 'ISF Startup Jathara 2026', 'International Startup Foundation (ISF)',
      'GIET University, Gunupur, Odisha', '2026-12-17', '2026-12-18', '2026-12-20', 'Welcome dinner',
      'https://www.startupjathara.com/', 'published', true)`);
}

/**
 * Run queries as a signed-in client (role `authenticated` with the user's
 * JWT claims) or as an anonymous client when uid is null. RLS applies.
 */
export async function asClient<T>(pg: PGlite, uid: string | null, work: (sql: Sql) => Promise<T>): Promise<T> {
  return pg.transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true)`, [uid ? 'authenticated' : 'anon']);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' }),
    ]);
    return work(sqlOf(tx));
  });
}
