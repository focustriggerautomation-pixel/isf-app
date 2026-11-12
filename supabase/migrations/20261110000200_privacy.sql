-- R-10 (HDP-29, HDP-18 sections 4 and 5), scope chosen by the owner on 7 Nov 2026 while HQ-11 is
-- still open: consent records and a data-request route. No deletion job is added here (only the
-- HQ-29 takeover purge exists); requests are recorded and handled by Super Admin.

-- ======================================================================== consents
-- Append-only: every change is a new row; the latest row per (user, purpose) is the current state.
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('whatsapp_updates')),
  granted boolean not null,
  source text not null check (source in ('app_setting', 'registration_form', 'admin')),
  notice_version text check (char_length(notice_version) <= 40),
  at timestamptz not null default now()
);
create index consents_current on public.consents (user_id, purpose, at desc);
alter table public.consents enable row level security;
create policy consents_read on public.consents for select to authenticated
  using (user_id = auth.uid() or (select app.is_super_admin()));
revoke insert, update, delete on public.consents from anon, authenticated;

-- ==================================================================== data requests
-- Access (a copy) and deletion requests (HDP-18 section 5). Handled by people, not by a job.
create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('export', 'delete', 'correct')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'rejected')),
  operation_id text,
  created_at timestamptz not null default now(),
  handled_by uuid,
  handled_at timestamptz,
  unique (user_id, operation_id)
);
create index data_requests_open on public.data_requests (created_at) where status in ('open', 'in_progress');
alter table public.data_requests enable row level security;
create policy data_requests_read on public.data_requests for select to authenticated
  using (user_id = auth.uid() or (select app.is_super_admin()));
revoke insert, update, delete on public.data_requests from anon, authenticated;

-- ============================================================ WhatsApp opt-in / out
-- Keyed by the number hash (no link to an account). STOP is honoured at once (HDP-18 section 4).
create table helpdesk.wa_consents (
  number_hash text primary key,
  opted_out boolean not null,
  source text not null check (source in ('whatsapp_reply')),
  updated_at timestamptz not null default now()
);
alter table helpdesk.wa_consents enable row level security;
revoke all on helpdesk.wa_consents from public, anon, authenticated;
grant select, insert, update on helpdesk.wa_consents to helpdesk_service, service_role;
create policy service_all on helpdesk.wa_consents for all to helpdesk_service using (true) with check (true);

create or replace function helpdesk.wa_set_opt_out(p_hash text, p_opted_out boolean) returns void
language sql security invoker set search_path = helpdesk as $$
  insert into helpdesk.wa_consents (number_hash, opted_out, source) values (p_hash, p_opted_out, 'whatsapp_reply')
  on conflict (number_hash) do update set opted_out = excluded.opted_out, updated_at = now();
$$;
revoke execute on function helpdesk.wa_set_opt_out(text, boolean) from public, anon, authenticated;
grant execute on function helpdesk.wa_set_opt_out(text, boolean) to helpdesk_service, service_role;
