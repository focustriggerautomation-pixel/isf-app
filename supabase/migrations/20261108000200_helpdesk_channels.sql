-- AI Help Desk, phase 4 (docs/helpdesk HDP-09, HDP-31): what the website and WhatsApp channels need.
-- Shared rate buckets; WhatsApp store-first queue, OTP sessions (R-14) and outbound queue; the
-- sender (every 10 seconds) and sweeper (every minute) schedules. All rows hold the least possible
-- personal data: numbers are keyed hashes, and the encrypted number and message are cleared as soon
-- as a message is answered or sent. No message text is kept after that (HDP-18).

-- ====================================================================== rate buckets
-- True while `p_key` has had at most `p_limit` hits in the current fixed window (G-IN-02).
create or replace function helpdesk.rate_hit(p_key text, p_window_seconds int, p_limit int) returns boolean
language plpgsql security invoker set search_path = helpdesk as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1));
  n int;
begin
  insert into helpdesk.rate_buckets (key_hash, window_start, count) values (left(p_key, 128), w, 1)
    on conflict (key_hash, window_start) do update set count = rate_buckets.count + 1
    returning count into n;
  return n <= p_limit;
end;
$$;

-- ======================================================================== WhatsApp in
alter table helpdesk.wa_inbound
  add column payload text,                    -- encrypted sender number and message; null once processed
  add column updated_at timestamptz not null default now();
create index wa_inbound_waiting on helpdesk.wa_inbound (updated_at) where status in ('queued', 'processing');

create or replace function helpdesk.wa_store_inbound(p_id text, p_hash text, p_payload text, p_trace text) returns boolean
language sql security invoker set search_path = helpdesk as $$
  with ins as (
    insert into helpdesk.wa_inbound (meta_message_id, number_hash, payload, trace_id)
    values (left(p_id, 200), p_hash, p_payload, left(p_trace, 64))
    on conflict (meta_message_id) do nothing
    returning 1
  )
  select exists (select 1 from ins);
$$;

create or replace function helpdesk.wa_claim_inbound(p_id text) returns boolean
language sql security invoker set search_path = helpdesk as $$
  with c as (
    update helpdesk.wa_inbound set status = 'processing', attempts = attempts + 1, updated_at = now()
    where meta_message_id = p_id and status = 'queued'
    returning 1
  )
  select exists (select 1 from c);
$$;

-- The sweeper: anything left queued or processing for too long is taken again (HDP-09 section 4.2).
create or replace function helpdesk.wa_claim_stale(p_older_seconds int, p_limit int) returns jsonb
language sql security invoker set search_path = helpdesk as $$
  with picked as (
    select meta_message_id from helpdesk.wa_inbound
    where status in ('queued', 'processing') and payload is not null
      and updated_at < now() - make_interval(secs => p_older_seconds)
    order by updated_at limit least(p_limit, 200)
    for update skip locked
  ), c as (
    update helpdesk.wa_inbound i set status = 'processing', attempts = attempts + 1, updated_at = now()
    from picked where i.meta_message_id = picked.meta_message_id
    returning i.meta_message_id, i.number_hash, i.payload, i.trace_id, i.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('metaMessageId', meta_message_id, 'numberHash', number_hash,
    'payload', payload, 'traceId', trace_id, 'attempts', attempts)), '[]'::jsonb) from c;
$$;

create or replace function helpdesk.wa_finish_inbound(p_id text, p_status text) returns void
language sql security invoker set search_path = helpdesk as $$
  update helpdesk.wa_inbound set status = p_status, payload = null, updated_at = now()
  where meta_message_id = p_id and p_status in ('answered', 'failed');
$$;

-- ==================================================================== WhatsApp sessions
-- OTP verification for public answers (OS-35, R-14). No user id, no registration link.
create table helpdesk.wa_sessions (
  number_hash text primary key,
  verified_until timestamptz,
  otp_hash text,
  otp_expires_at timestamptz,
  otp_attempts integer not null default 0,
  sends_window_start timestamptz,
  sends_in_window integer not null default 0,
  sends_day date,
  sends_today integer not null default 0,
  lockout_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table helpdesk.wa_sessions enable row level security;
revoke all on helpdesk.wa_sessions from public, anon, authenticated;
grant select, insert, update on helpdesk.wa_sessions to helpdesk_service, service_role;
create policy service_all on helpdesk.wa_sessions for all to helpdesk_service using (true) with check (true);

create or replace function helpdesk.wa_get_session(p_hash text) returns jsonb
language sql stable security invoker set search_path = helpdesk as $$
  select jsonb_build_object('numberHash', number_hash, 'verifiedUntil', verified_until, 'otpHash', otp_hash,
    'otpExpiresAt', otp_expires_at, 'otpAttempts', otp_attempts, 'sendsWindowStart', sends_window_start,
    'sendsInWindow', sends_in_window, 'sendsDay', sends_day, 'sendsToday', sends_today, 'lockoutUntil', lockout_until)
  from helpdesk.wa_sessions where number_hash = p_hash;
$$;

create or replace function helpdesk.wa_put_session(p jsonb) returns void
language sql security invoker set search_path = helpdesk as $$
  insert into helpdesk.wa_sessions (number_hash, verified_until, otp_hash, otp_expires_at, otp_attempts,
    sends_window_start, sends_in_window, sends_day, sends_today, lockout_until, updated_at)
  values (p->>'numberHash', (p->>'verifiedUntil')::timestamptz, p->>'otpHash', (p->>'otpExpiresAt')::timestamptz,
    coalesce((p->>'otpAttempts')::int, 0), (p->>'sendsWindowStart')::timestamptz, coalesce((p->>'sendsInWindow')::int, 0),
    (p->>'sendsDay')::date, coalesce((p->>'sendsToday')::int, 0), (p->>'lockoutUntil')::timestamptz, now())
  on conflict (number_hash) do update set
    verified_until = excluded.verified_until, otp_hash = excluded.otp_hash, otp_expires_at = excluded.otp_expires_at,
    otp_attempts = excluded.otp_attempts, sends_window_start = excluded.sends_window_start,
    sends_in_window = excluded.sends_in_window, sends_day = excluded.sends_day, sends_today = excluded.sends_today,
    lockout_until = excluded.lockout_until, updated_at = now();
$$;

-- ======================================================================= WhatsApp out
-- The number is stored encrypted (text, base64) until the message is sent or has failed.
alter table helpdesk.wa_outbound
  alter column to_number type text using encode(to_number, 'base64'),
  alter column to_number drop not null,
  add column next_attempt_at timestamptz not null default now();
create index wa_outbound_waiting on helpdesk.wa_outbound (next_attempt_at) where status = 'queued';

create or replace function helpdesk.wa_enqueue(p_to text, p_body text) returns bigint
language sql security invoker set search_path = helpdesk as $$
  insert into helpdesk.wa_outbound (to_number, body_ref) values (p_to, p_body) returning id;
$$;

create or replace function helpdesk.wa_claim_outbound(p_limit int) returns jsonb
language sql security invoker set search_path = helpdesk as $$
  with picked as (
    select id from helpdesk.wa_outbound
    where (status = 'queued' and next_attempt_at <= now())
       or (status = 'sending' and next_attempt_at < now() - interval '2 minutes')
    order by id limit least(p_limit, 500)
    for update skip locked
  ), c as (
    update helpdesk.wa_outbound o set status = 'sending', attempts = attempts + 1, next_attempt_at = now()
    from picked where o.id = picked.id
    returning o.id, o.to_number, o.body_ref, o.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'toNumber', to_number, 'body', body_ref,
    'attempts', attempts) order by id), '[]'::jsonb) from c;
$$;

create or replace function helpdesk.wa_mark_outbound(p_id bigint, p_status text) returns void
language sql security invoker set search_path = helpdesk as $$
  update helpdesk.wa_outbound set
    status = p_status,
    sent_at = case when p_status = 'sent' then now() else sent_at end,
    -- back-off for a retry: 5 s, 10 s, 20 s ... up to 5 minutes
    next_attempt_at = case when p_status = 'queued' then now() + make_interval(secs => least(300, 5 * power(2, greatest(attempts - 1, 0))::int)) else next_attempt_at end,
    to_number = case when p_status in ('sent', 'failed') then null else to_number end
  where id = p_id and p_status in ('sent', 'queued', 'failed');
$$;

create or replace function helpdesk.wa_queue_stats() returns jsonb
language sql stable security invoker set search_path = helpdesk as $$
  select jsonb_build_object(
    'inbound', (select count(*) from helpdesk.wa_inbound where status in ('queued', 'processing')),
    'oldestInboundSeconds', coalesce((select extract(epoch from now() - min(updated_at))::int from helpdesk.wa_inbound
                                      where status in ('queued', 'processing')), 0),
    'outbound', (select count(*) from helpdesk.wa_outbound where status in ('queued', 'sending')),
    'oldestOutboundSeconds', coalesce((select extract(epoch from now() - min(created_at))::int from helpdesk.wa_outbound
                                       where status in ('queued', 'sending')), 0));
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'helpdesk.rate_hit(text, int, int)', 'helpdesk.wa_store_inbound(text, text, text, text)',
    'helpdesk.wa_claim_inbound(text)', 'helpdesk.wa_claim_stale(int, int)', 'helpdesk.wa_finish_inbound(text, text)',
    'helpdesk.wa_get_session(text)', 'helpdesk.wa_put_session(jsonb)', 'helpdesk.wa_enqueue(text, text)',
    'helpdesk.wa_claim_outbound(int)', 'helpdesk.wa_mark_outbound(bigint, text)', 'helpdesk.wa_queue_stats()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to helpdesk_service, service_role', f);
  end loop;
end;
$$;

-- ================================================================ sender and sweeper
-- Generalises the activation request: asks helpdesk-ops to run one action (activate, send, sweep),
-- with the same Vault secrets. Without them, nothing is sent and the scan reports the backlog.
create or replace function helpdesk.call_ops(p_action text) returns void
language plpgsql security definer set search_path = helpdesk as $$
declare
  ops_url text;
  ops_secret text;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'helpdesk_ops_url'$q$ into ops_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'helpdesk_ops_secret'$q$ into ops_secret;
  exception when others then
    return;
  end;
  if ops_url is null or ops_secret is null then return; end if;
  execute $q$select net.http_post(url := $1, body := jsonb_build_object('action', $3),
      headers := jsonb_build_object('content-type', 'application/json', 'x-helpdesk-ops-secret', $2))$q$
    using ops_url, ops_secret, p_action;
exception when others then
  raise warning 'helpdesk ops request (%) not sent: %', p_action, sqlerrm;
end;
$$;
revoke execute on function helpdesk.call_ops(text) from public, anon, authenticated, helpdesk_service;

create or replace function helpdesk.request_activation() returns void
language sql security definer set search_path = helpdesk as $$
  select helpdesk.call_ops('activate');
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      execute $cron$ select cron.schedule('helpdesk-wa-send', '10 seconds',
        $job$select helpdesk.call_ops('send') where exists (select 1 from helpdesk.wa_outbound where status in ('queued', 'sending'))$job$) $cron$;
    exception when others then
      -- Older pg_cron without second-level schedules: once a minute (sending also happens right after answering).
      execute $cron$ select cron.schedule('helpdesk-wa-send', '* * * * *',
        $job$select helpdesk.call_ops('send') where exists (select 1 from helpdesk.wa_outbound where status in ('queued', 'sending'))$job$) $cron$;
    end;
    execute $cron$ select cron.schedule('helpdesk-wa-sweep', '* * * * *',
      $job$select helpdesk.call_ops('sweep') where exists (select 1 from helpdesk.wa_inbound where status in ('queued', 'processing'))$job$) $cron$;
  end if;
end;
$$;
