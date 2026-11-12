-- AI Help Desk, phase 4: staff takeover of WhatsApp conversations (HR-H-04, HDP-09 section 4.3).
-- Retention policy HQ-29, approved by the owner on 7 Nov 2026, word for word:
--   1. Store message content only when staff takeover is needed.
--   2. Delete it within 24 hours after the handover is closed.
--   3. Keep only necessary redacted audit metadata.
-- So: content is stored only for conversations a person asked to hand to staff, always encrypted
-- (AES-GCM, HELPDESK_WA_KEY); a job every 15 minutes deletes it once a handover has been closed for
-- 23 hours (so always within 24 hours), and keeps only times, counts and staff ids.
-- No deadline exists for a handover that is never closed (not approved; none is invented). The
-- scan reports open takeovers and any content past its deadline.

-- ============================================================================ tables
create table helpdesk.wa_takeovers (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  number_hash text,                -- keyed hash; cleared when the content is deleted
  to_number text,                  -- encrypted number for staff replies; cleared at close
  status text not null default 'requested' check (status in ('requested', 'active', 'closed')),
  assigned_to uuid,                -- staff member who holds the conversation (public.profiles.uid)
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_user_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid,
  close_reason text check (close_reason in ('resolved', 'no_reply', 'not_needed', 'other')),
  message_count integer not null default 0,
  purged_at timestamptz,
  check ((status = 'closed') = (closed_at is not null))
);
-- One open takeover per number.
create unique index wa_takeovers_one_open on helpdesk.wa_takeovers (number_hash)
  where status in ('requested', 'active');
create index wa_takeovers_purge on helpdesk.wa_takeovers (closed_at) where status = 'closed' and purged_at is null;

create table helpdesk.wa_takeover_messages (
  id bigint generated always as identity primary key,
  takeover_id uuid not null references helpdesk.wa_takeovers (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  body text not null,              -- encrypted (AES-GCM, base64 of iv and ciphertext); never plain text
  staff_uid uuid,                  -- author of an 'out' message
  created_at timestamptz not null default now()
);
create index wa_takeover_messages_by_takeover on helpdesk.wa_takeover_messages (takeover_id, id);

-- No client access at all. The Help Desk role may open takeovers and add incoming messages but
-- cannot read message content back; staff read and reply only through the audited api function.
alter table helpdesk.wa_takeovers enable row level security;
alter table helpdesk.wa_takeover_messages enable row level security;
revoke all on helpdesk.wa_takeovers, helpdesk.wa_takeover_messages from public, anon, authenticated;
grant select, insert, update on helpdesk.wa_takeovers to helpdesk_service;
grant insert on helpdesk.wa_takeover_messages to helpdesk_service;
grant select, insert, update, delete on helpdesk.wa_takeovers, helpdesk.wa_takeover_messages to service_role;
create policy service_all on helpdesk.wa_takeovers for all to helpdesk_service using (true) with check (true);
create policy service_insert on helpdesk.wa_takeover_messages for insert to helpdesk_service with check (true);

-- ================================================================ Help Desk functions
create or replace function helpdesk.wa_takeover_open(p_hash text) returns jsonb
language sql stable security invoker set search_path = helpdesk as $$
  select jsonb_build_object('id', id, 'status', status)
  from helpdesk.wa_takeovers where number_hash = p_hash and status in ('requested', 'active');
$$;

-- Opens a takeover unless one is already open for this number; returns the open one either way.
create or replace function helpdesk.wa_takeover_request(p_event text, p_hash text, p_to text) returns jsonb
language plpgsql security invoker set search_path = helpdesk as $$
declare
  t record;
begin
  insert into helpdesk.wa_takeovers (event_id, number_hash, to_number)
  values (p_event, p_hash, p_to)
  on conflict (number_hash) where status in ('requested', 'active') do nothing
  returning id, status into t;
  if found then
    return jsonb_build_object('id', t.id, 'status', t.status, 'created', true);
  end if;
  select id, status into t from helpdesk.wa_takeovers where number_hash = p_hash and status in ('requested', 'active');
  return jsonb_build_object('id', t.id, 'status', t.status, 'created', false);
end;
$$;

-- An incoming message for an open takeover (encrypted by the caller). Ignored once closed.
create or replace function helpdesk.wa_takeover_add_in(p_id uuid, p_body text) returns boolean
language sql security invoker set search_path = helpdesk as $$
  with t as (
    update helpdesk.wa_takeovers set last_user_at = now(), message_count = message_count + 1
    where id = p_id and status in ('requested', 'active')
    returning id
  ), m as (
    insert into helpdesk.wa_takeover_messages (takeover_id, direction, body)
    select id, 'in', p_body from t
    returning 1
  )
  select exists (select 1 from m);
$$;

create or replace function helpdesk.wa_takeover_stats() returns jsonb
language sql stable security invoker set search_path = helpdesk as $$
  select jsonb_build_object(
    'open', (select count(*) from helpdesk.wa_takeovers where status in ('requested', 'active')),
    'oldestOpenSeconds', coalesce((select extract(epoch from now() - min(requested_at))::int
                                   from helpdesk.wa_takeovers where status in ('requested', 'active')), 0),
    -- content still held more than 24 hours after its handover closed: must always be 0
    'overdue', (select count(*) from helpdesk.wa_takeovers
                where status = 'closed' and purged_at is null and closed_at < now() - interval '24 hours'));
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'helpdesk.wa_takeover_open(text)', 'helpdesk.wa_takeover_request(text, text, text)',
    'helpdesk.wa_takeover_add_in(uuid, text)', 'helpdesk.wa_takeover_stats()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to helpdesk_service, service_role', f);
  end loop;
end;
$$;

-- ======================================================================== deletion
-- HQ-29 rule 2: delete the content (messages, number hash, encrypted number) of handovers closed
-- 23 hours ago or more. Runs every 15 minutes, so content is gone within 24 hours of closing.
-- What stays (rule 3): id, event, status, times, message count, staff ids, close reason.
create or replace function helpdesk.wa_takeover_purge() returns integer
language sql security definer set search_path = helpdesk as $$
  with p as (
    update helpdesk.wa_takeovers set number_hash = null, to_number = null, purged_at = now()
    where status = 'closed' and purged_at is null and closed_at <= now() - interval '23 hours'
    returning id
  ), d as (
    delete from helpdesk.wa_takeover_messages m using p where m.takeover_id = p.id returning 1
  )
  select count(*)::int from p;
$$;
revoke execute on function helpdesk.wa_takeover_purge() from public, anon, authenticated, helpdesk_service;
grant execute on function helpdesk.wa_takeover_purge() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$ select cron.schedule('helpdesk-wa-takeover-purge', '*/15 * * * *',
      $job$select helpdesk.wa_takeover_purge()$job$) $cron$;
  end if;
end;
$$;

-- ================================================================== outbound bodies
-- Outgoing message bodies are now encrypted by the sender of the row (Help Desk or api), and the
-- body is cleared together with the number once the message is sent or has failed.
create or replace function helpdesk.wa_mark_outbound(p_id bigint, p_status text) returns void
language sql security invoker set search_path = helpdesk as $$
  update helpdesk.wa_outbound set
    status = p_status,
    sent_at = case when p_status = 'sent' then now() else sent_at end,
    -- back-off for a retry: 5 s, 10 s, 20 s ... up to 5 minutes
    next_attempt_at = case when p_status = 'queued' then now() + make_interval(secs => least(300, 5 * power(2, greatest(attempts - 1, 0))::int)) else next_attempt_at end,
    to_number = case when p_status in ('sent', 'failed') then null else to_number end,
    body_ref = case when p_status in ('sent', 'failed') then '' else body_ref end
  where id = p_id and p_status in ('sent', 'queued', 'failed');
$$;
-- Bodies queued before this change were plain JSON; none exist outside development.
update helpdesk.wa_outbound set body_ref = '' where status in ('sent', 'failed');
