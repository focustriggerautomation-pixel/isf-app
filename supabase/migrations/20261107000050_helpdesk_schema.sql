-- AI Help Desk module (docs/helpdesk, HDP-08 section 3, HDP-19 section 3, backend item R-06).
-- An isolated schema with its own role: `helpdesk_service` can use helpdesk.* and read the
-- pack bucket, and has no rights on public tables. Clients (anon, authenticated) get nothing.

create schema if not exists helpdesk;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'helpdesk_service') then
    create role helpdesk_service nologin noinherit;
  end if;
  -- Lets the data API switch to the role (Supabase only; absent in plain Postgres).
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant helpdesk_service to authenticator;
  end if;
end;
$$;

grant usage on schema helpdesk to helpdesk_service, service_role;
-- Functions added to helpdesk later are not executable by everyone unless granted on purpose.
alter default privileges in schema helpdesk revoke execute on functions from public;

-- event_id is plain text until events move into the database (R-07).

create table helpdesk.pack_releases (
  id bigint generated always as identity primary key,
  event_id text not null,
  pack_version integer not null check (pack_version > 0),
  path text not null,
  content_hash text not null,
  size_bytes integer not null check (size_bytes >= 0),
  status text not null default 'ready' check (status in ('ready', 'active', 'rejected', 'superseded')),
  error_code text,
  error_detail text,
  built_at timestamptz not null default now(),
  unique (event_id, pack_version)
);

create table helpdesk.active_packs (
  event_id text primary key,
  pack_version integer not null,
  activated_at timestamptz not null default now(),
  foreign key (event_id, pack_version) references helpdesk.pack_releases (event_id, pack_version)
);

-- Website chats are not stored. Retention of the other rows waits for approval (see the note below).
create table helpdesk.conversations (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  channel text not null check (channel in ('app', 'website', 'whatsapp')),
  audience text not null,
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  user_ref text,
  state jsonb not null default '{}'::jsonb
);

create table helpdesk.wa_inbound (
  meta_message_id text primary key,
  number_hash text not null,
  received_at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued', 'processing', 'answered', 'failed')),
  attempts integer not null default 0,
  trace_id text
);

create table helpdesk.wa_outbound (
  id bigint generated always as identity primary key,
  to_number bytea not null, -- encrypted by the Help Desk function, never plain text
  body_ref text not null,
  status text not null default 'queued', -- values are set by the WhatsApp sender (phase 4); HDP-08 lists none
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table helpdesk.stage_counters (
  event_id text not null,
  minute timestamptz not null,
  stage text not null,
  code text not null,
  channel text not null,
  level text not null default '',
  count integer not null default 0,
  p95_ms integer,
  primary key (event_id, minute, stage, code, channel, level)
);

create table helpdesk.failures (
  id bigint generated always as identity primary key,
  trace_id text not null,
  event_id text,
  channel text,
  stage text not null,
  code text not null,
  at timestamptz not null default now(),
  pack_version integer
);

create table helpdesk.answer_counts (
  event_id text not null,
  answer_id text not null,
  level text not null,
  channel text not null,
  language text not null default 'en',
  hour timestamptz not null,
  count integer not null default 0,
  primary key (event_id, answer_id, level, channel, language, hour)
);

create table helpdesk.feedback_counts (
  event_id text not null,
  answer_id text not null,
  reason text not null,
  hour timestamptz not null,
  count integer not null default 0,
  primary key (event_id, answer_id, reason, hour)
);

create table helpdesk.unmatched_counts (
  event_id text not null,
  channel text not null,
  topic text not null,
  hour timestamptz not null,
  count integer not null default 0,
  primary key (event_id, channel, topic, hour)
);

create table helpdesk.rate_buckets (
  key_hash text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key_hash, window_start)
);

create table helpdesk.abuse_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  user_ref text not null,
  rule text not null,
  count integer not null default 1,
  at timestamptz not null default now()
);

create table helpdesk.scan_runs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  event_id text,
  results jsonb not null default '{}'::jsonb,
  overall text not null
);

-- Row-level security on, one policy for the service role, nothing for clients.
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'helpdesk' loop
    execute format('alter table helpdesk.%I enable row level security', t);
    execute format('revoke all on helpdesk.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on helpdesk.%I to helpdesk_service, service_role', t);
    execute format(
      'create policy service_all on helpdesk.%I for all to helpdesk_service using (true) with check (true)', t
    );
  end loop;
end;
$$;
grant usage on all sequences in schema helpdesk to helpdesk_service, service_role;

-- Never any rights on business tables (HDP-19 section 3; proved in helpdesk-schema.test.ts).
revoke all on all tables in schema public from helpdesk_service;
revoke all on all sequences in schema public from helpdesk_service;

-- Retention is deliberately NOT implemented here: the periods in HDP-08 are Proposed and wait for
-- the owner's approval (HQ-11). Nothing in this migration deletes data. R-10 adds the jobs once approved.

-- Pack bucket: written by the backend (service role), read by the Help Desk role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('helpdesk-packs', 'helpdesk-packs', false, 5242880, array['application/json'])
on conflict (id) do nothing;

grant usage on schema storage to helpdesk_service;
grant select on storage.objects, storage.buckets to helpdesk_service;
create policy helpdesk_pack_read on storage.objects for select to helpdesk_service
  using (bucket_id = 'helpdesk-packs');
