-- AI Help Desk, phase 3 (docs/helpdesk HDP-31): what the Help Desk engine and helpdesk-ops need.
-- Backend side: helpdesk_api.whoami() (live audience for a signed-in user). Help Desk side:
-- batched counter and failure writes, release activation, golden questions, the scan's counts,
-- and the activation trigger and safety-net job (HDP-06 section 3).

-- ============================================================ backend contract
-- The Help Desk role cannot read profiles, so the live role reaches it only through this function,
-- called with the user's own token (D-013a). Suspended accounts get "not_permitted".
create or replace function helpdesk_api.whoami(event_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or app.active_role() is null or event_id is distinct from 'startup-jathara-2026' then
    return jsonb_build_object('status', 'not_permitted', 'audience', 'public');
  end if;
  return jsonb_build_object('status', 'ok', 'audience', app.helpdesk_audience());
end;
$$;
revoke execute on function helpdesk_api.whoami(text) from public, anon;
grant execute on function helpdesk_api.whoami(text) to authenticated;

-- ======================================================== Help Desk own tables
-- Golden questions per event (HDP-22 section 2), written by the testing team (service role or SQL).
create table helpdesk.golden_questions (
  id text not null,
  event_id text not null,
  question text not null check (char_length(question) between 1 and 1000),
  channel text not null check (channel in ('app', 'website', 'whatsapp')),
  audience text not null check (audience in ('public', 'attendee', 'volunteer', 'staff')),
  expect text not null check (
    expect in ('answer', 'choose', 'not_found', 'refusal', 'off_topic', 'sign_in', 'safety', 'secret_warning', 'no_personal_data')
  ),
  answer_id text,
  created_at timestamptz not null default now(),
  primary key (event_id, id),
  check (expect <> 'answer' or answer_id is not null)
);
alter table helpdesk.golden_questions enable row level security;
revoke all on helpdesk.golden_questions from public, anon, authenticated;
grant select on helpdesk.golden_questions to helpdesk_service;
grant select, insert, update, delete on helpdesk.golden_questions to service_role;
create policy service_read on helpdesk.golden_questions for select to helpdesk_service using (true);

-- ================================================== batched writes (HD-19, HDP-21)
-- One call per worker every 10 seconds: counts are added, never overwritten.
create or replace function helpdesk.add_counters(batch jsonb) returns void
language sql security invoker set search_path = helpdesk as $$
  insert into helpdesk.stage_counters (event_id, minute, stage, code, channel, level, count, p95_ms)
  select r->>'eventId', (r->>'minute')::timestamptz, r->>'stage', r->>'code', r->>'channel', coalesce(r->>'level', ''),
         (r->>'count')::int, (r->>'p95Ms')::int
  from jsonb_array_elements(coalesce(batch->'stage', '[]')) r
  on conflict (event_id, minute, stage, code, channel, level) do update
    set count = stage_counters.count + excluded.count,
        p95_ms = greatest(stage_counters.p95_ms, excluded.p95_ms);

  insert into helpdesk.answer_counts (event_id, answer_id, level, channel, language, hour, count)
  select r->>'eventId', r->>'answerId', r->>'level', r->>'channel', r->>'language', (r->>'hour')::timestamptz, (r->>'count')::int
  from jsonb_array_elements(coalesce(batch->'answers', '[]')) r
  on conflict (event_id, answer_id, level, channel, language, hour) do update
    set count = answer_counts.count + excluded.count;

  insert into helpdesk.unmatched_counts (event_id, channel, topic, hour, count)
  select r->>'eventId', r->>'channel', left(r->>'topic', 60), (r->>'hour')::timestamptz, (r->>'count')::int
  from jsonb_array_elements(coalesce(batch->'unmatched', '[]')) r
  on conflict (event_id, channel, topic, hour) do update set count = unmatched_counts.count + excluded.count;

  insert into helpdesk.feedback_counts (event_id, answer_id, reason, hour, count)
  select r->>'eventId', r->>'answerId', r->>'reason', (r->>'hour')::timestamptz, (r->>'count')::int
  from jsonb_array_elements(coalesce(batch->'feedback', '[]')) r
  where r->>'reason' in ('wrong', 'out_of_date', 'unclear', 'missing', 'other')
  on conflict (event_id, answer_id, reason, hour) do update set count = feedback_counts.count + excluded.count;
$$;

create or replace function helpdesk.record_failures(rows jsonb) returns void
language sql security invoker set search_path = helpdesk as $$
  insert into helpdesk.failures (trace_id, event_id, channel, stage, code, pack_version)
  select left(r->>'traceId', 64), r->>'eventId', r->>'channel', r->>'stage', r->>'code', (r->>'packVersion')::int
  from jsonb_array_elements(rows) r
  limit 2000;
$$;

-- Failure codes in the last N minutes, for the scan's LIMITS line.
create or replace function helpdesk.failure_counts(minutes int) returns jsonb
language sql stable security invoker set search_path = helpdesk as $$
  select coalesce(jsonb_object_agg(code, n), '{}'::jsonb)
  from (select code, count(*) n from helpdesk.failures
        where at > now() - make_interval(mins => least(greatest(minutes, 1), 1440)) group by code) c;
$$;

-- ============================================================= activation (P7)
-- Concurrency-safe and monotonic (phase 3 review, item 4): one activation per event at a time, and
-- the active version only ever increases. Overlapping runs (the release trigger and pg_cron) can
-- each pick a different "newest" release; the older one is then superseded, never activated, so
-- the last known good pack stays active. Returns what happened:
--   activated | already_active | not_newer (an equal or newer version is active) | not_ready | not_found
create or replace function helpdesk.activate_release(p_event_id text, p_version int) returns text
language plpgsql security invoker set search_path = helpdesk as $$
declare
  target_status text;
  current_version int;
begin
  perform pg_advisory_xact_lock(hashtext('helpdesk-activate:' || p_event_id));
  select status into target_status from helpdesk.pack_releases
    where event_id = p_event_id and pack_version = p_version for update;
  if not found then return 'not_found'; end if;
  select pack_version into current_version from helpdesk.active_packs where event_id = p_event_id for update;
  if current_version = p_version then return 'already_active'; end if;
  if current_version > p_version then
    update helpdesk.pack_releases set status = 'superseded'
      where event_id = p_event_id and pack_version = p_version and status = 'ready';
    return 'not_newer';
  end if;
  if target_status <> 'ready' then return 'not_ready'; end if;

  update helpdesk.pack_releases set status = 'superseded'
    where event_id = p_event_id and pack_version <> p_version
      and (status = 'active' or (status = 'ready' and pack_version < p_version));
  update helpdesk.pack_releases set status = 'active', error_code = null, error_detail = null
    where event_id = p_event_id and pack_version = p_version;
  insert into helpdesk.active_packs (event_id, pack_version, activated_at) values (p_event_id, p_version, now())
    on conflict (event_id) do update set pack_version = excluded.pack_version, activated_at = now();
  return 'activated';
end;
$$;

create or replace function helpdesk.reject_release(p_event_id text, p_version int, p_code text, p_detail text) returns void
language sql security invoker set search_path = helpdesk as $$
  update helpdesk.pack_releases set status = 'rejected', error_code = left(p_code, 40), error_detail = left(p_detail, 2000)
  where event_id = p_event_id and pack_version = p_version and status = 'ready';
$$;

create or replace function helpdesk.supersede_release(p_event_id text, p_version int) returns void
language sql security invoker set search_path = helpdesk as $$
  update helpdesk.pack_releases set status = 'superseded'
  where event_id = p_event_id and pack_version = p_version and status = 'ready';
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'helpdesk.add_counters(jsonb)', 'helpdesk.record_failures(jsonb)', 'helpdesk.failure_counts(int)',
    'helpdesk.activate_release(text, int)', 'helpdesk.reject_release(text, int, text, text)',
    'helpdesk.supersede_release(text, int)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to helpdesk_service, service_role', f);
  end loop;
end;
$$;

-- ================================================ pack version reservation
-- The builder reserves each version number in its own committed step before uploading, so a build
-- that fails after the upload burns its number instead of leaving a Storage file that blocks the next
-- build of the same version (phase 3 review, item 3). Versions may skip numbers; they only increase.
create table helpdesk.pack_version_counters (
  event_id text primary key,
  last_version integer not null check (last_version > 0)
);
alter table helpdesk.pack_version_counters enable row level security;
revoke all on helpdesk.pack_version_counters from public, anon, authenticated, helpdesk_service;
grant select, insert, update, delete on helpdesk.pack_version_counters to service_role;

-- ================================================= pack copies for the Help Desk
-- Supabase Storage cannot act as a custom role: its database role is reserved, so it cannot be
-- granted helpdesk_service. The pack builder therefore writes each signed file twice in one
-- transaction: to Storage (the canonical copy for audit, rollback and the static fallback) and
-- here, where the Help Desk reads it through the data API with its scoped key. The file is
-- byte-identical; the Help Desk verifies its HMAC and hash either way (P1, P3).
create table helpdesk.pack_files (
  event_id text not null,
  pack_version integer not null,
  body text not null,
  primary key (event_id, pack_version),
  foreign key (event_id, pack_version) references helpdesk.pack_releases (event_id, pack_version) on delete cascade
);
alter table helpdesk.pack_files enable row level security;
revoke all on helpdesk.pack_files from public, anon, authenticated;
grant select on helpdesk.pack_files to helpdesk_service;
grant select, insert, update, delete on helpdesk.pack_files to service_role;
create policy service_read on helpdesk.pack_files for select to helpdesk_service using (true);

-- ========================================== activation trigger and safety net
-- A new release asks helpdesk-ops to activate it; pg_cron asks again every minute for anything
-- still ready (FM-02). Both need pg_net and two Vault secrets, `helpdesk_ops_url` (the function URL)
-- and `helpdesk_ops_secret` (HELPDESK_OPS_SECRET). Without them nothing is sent and the release
-- waits; the scan then reports PACK_STALE.
create or replace function helpdesk.request_activation() returns void
language plpgsql security definer set search_path = helpdesk as $$
declare
  ops_url text;
  ops_secret text;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'helpdesk_ops_url'$q$ into ops_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'helpdesk_ops_secret'$q$ into ops_secret;
  exception when others then
    return; -- Vault not available here
  end;
  if ops_url is null or ops_secret is null then return; end if;
  execute $q$select net.http_post(url := $1, body := '{"action":"activate"}'::jsonb,
      headers := jsonb_build_object('content-type', 'application/json', 'x-helpdesk-ops-secret', $2))$q$
    using ops_url, ops_secret;
exception when others then
  -- Never fail the publish that inserted the release; the cron job retries.
  raise warning 'helpdesk activation request not sent: %', sqlerrm;
end;
$$;
revoke execute on function helpdesk.request_activation() from public, anon, authenticated, helpdesk_service;

create or replace function helpdesk.on_release_ready() returns trigger
language plpgsql security definer set search_path = helpdesk as $$
begin
  perform helpdesk.request_activation();
  return null;
end;
$$;
revoke execute on function helpdesk.on_release_ready() from public, anon, authenticated, helpdesk_service;

create trigger pack_release_ready after insert on helpdesk.pack_releases
  for each row when (new.status = 'ready') execute function helpdesk.on_release_ready();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$ select cron.schedule('helpdesk-activation-retry', '* * * * *',
      $job$select helpdesk.request_activation() where exists (select 1 from helpdesk.pack_releases where status = 'ready')$job$) $cron$;
  end if;
end;
$$;
