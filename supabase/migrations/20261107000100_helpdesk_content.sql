-- AI Help Desk, phase 2 backend (docs/helpdesk HDP-29 R-02 to R-05, HDP-08 section 2, HDP-06 section 8).
-- Content the Help Desk answers from is written only through the api, with history, so every
-- change rebuilds the Help Desk pack. Event IDs stay text until events move into the database (R-07).

-- ============================================================ R-05 help-request origin
alter table public.assistance_requests
  add column source text not null default 'app' check (source in ('app', 'helpdesk')),
  add column channel text not null default 'app' check (channel in ('app', 'whatsapp')),
  add column event_id text;

-- ================================================================ audiences
-- The Help Desk audience of the caller (HDP-02 section 3); 'public' when signed out or suspended.
create or replace function app.helpdesk_audience() returns text
language sql stable security definer set search_path = public as $$
  select case app.active_role()
    when 'visitor' then 'attendee'
    when 'volunteer' then 'volunteer'
    when 'faculty' then 'staff' when 'desk' then 'staff' when 'lead' then 'staff' when 'super_admin' then 'staff'
    else 'public'
  end
$$;
grant execute on function app.helpdesk_audience() to anon, authenticated;

-- ============================================================== R-02 FAQs
alter table public.faqs
  add column event_id text,
  add column audience text[] not null default '{public}'
    check (cardinality(audience) > 0 and audience <@ array['public', 'attendee', 'volunteer', 'staff']),
  add column category integer check (category between 0 and 99),
  add column language text not null default 'en' check (language ~ '^[a-z]{2}$'),
  add column question_variants text[] not null default '{}' check (cardinality(question_variants) <= 30),
  add column time_sensitive boolean not null default false,
  add column valid_until timestamptz,
  add column owner_role text,
  add column source_ref text,
  add column status text not null default 'draft' check (status in ('draft', 'published', 'withdrawn')),
  add column version integer not null default 0,
  add column published_at timestamptz,
  add column published_by text;

-- Existing rows: what was published stays published.
update public.faqs set status = 'published', version = 1, published_at = updated_at where published;

alter table public.faqs
  add constraint faqs_published_matches_status check (published = (status = 'published')),
  add constraint faqs_time_sensitive_dated check (not time_sensitive or valid_until is not null);

create table public.faq_history (
  faq_id text not null references public.faqs (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('published', 'updated', 'withdrawn', 'drafted')),
  snapshot jsonb not null,
  reason text,
  actor_uid text not null,
  at timestamptz not null default now(),
  primary key (faq_id, version)
);
alter table public.faq_history enable row level security;
create policy faq_history_read on public.faq_history for select to authenticated using ((select app.is_super_admin()));

-- Published FAQs are shown to the audiences they are written for; drafts only to Super Admin.
drop policy if exists faqs_read on public.faqs;
create policy faqs_read on public.faqs for select to anon, authenticated
  using ((published and ('public' = any (audience) or app.helpdesk_audience() = any (audience)))
         or (select app.is_super_admin()));

-- Writes go through the api (saveFaq), never directly.
drop policy if exists faqs_insert on public.faqs;
drop policy if exists faqs_update on public.faqs;
revoke insert, update, delete on public.faqs, public.faq_history from anon, authenticated;

-- ===================================================== R-03 safety route and contacts
-- Text per language ({"en": "..."}); contact hours and languages live in each helpdesk_contacts item.
alter table public.event_info
  add column safety_route jsonb not null default '{}'::jsonb check (jsonb_typeof(safety_route) = 'object'),
  add column emergency_guidance jsonb not null default '{}'::jsonb check (jsonb_typeof(emergency_guidance) = 'object');

-- Venues are in the Help Desk pack too, so they are also written only through the api (saveVenue).
drop policy if exists venues_insert on public.venues;
drop policy if exists venues_update on public.venues;
revoke insert, update, delete on public.venues from anon, authenticated;

drop policy if exists event_info_insert on public.event_info;
drop policy if exists event_info_update on public.event_info;
revoke insert, update, delete on public.event_info from anon, authenticated;

-- ================================================ R-02 Help Desk answers and wording
-- Answers, quick prompts, synonym lists and templates (HDP-08 section 2). Reached by the
-- Help Desk only through the pack file, so only Super Admin reads the table directly.
create table public.helpdesk_answers (
  id text primary key,
  event_id text not null,
  kind text not null check (kind in ('answer', 'quick_prompt', 'synonyms', 'template')),
  intent text not null check (intent ~ '^[a-z0-9_.-]{2,80}$'),
  audience text[] not null default '{public}'
    check (cardinality(audience) > 0 and audience <@ array['public', 'attendee', 'volunteer', 'staff']),
  category integer check (category between 0 and 99),
  language text not null default 'en' check (language ~ '^[a-z]{2}$'),
  text text check (char_length(text) <= 2000),
  question_variants text[] not null default '{}' check (cardinality(question_variants) <= 30),
  requires_lookup text check (
    requires_lookup in ('registration.status', 'pass.available', 'assistance.list', 'volunteer.assigned', 'session.next')
  ),
  time_sensitive boolean not null default false,
  valid_until timestamptz,
  owner_role text,
  source_ref text,
  status text not null default 'draft' check (status in ('draft', 'published', 'withdrawn')),
  version integer not null default 1,
  published_at timestamptz,
  published_by text,
  updated_at timestamptz not null default now(),
  check (not time_sensitive or valid_until is not null),
  check (requires_lookup is null or kind = 'answer')
);
create unique index helpdesk_answers_one_template on public.helpdesk_answers (event_id, intent, language)
  where kind = 'template' and status = 'published';

create table public.helpdesk_answer_history (
  answer_id text not null references public.helpdesk_answers (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('published', 'updated', 'withdrawn', 'drafted')),
  snapshot jsonb not null,
  reason text,
  actor_uid text not null,
  at timestamptz not null default now(),
  primary key (answer_id, version)
);

alter table public.helpdesk_answers enable row level security;
alter table public.helpdesk_answer_history enable row level security;
create policy helpdesk_answers_read on public.helpdesk_answers for select to authenticated
  using ((select app.is_super_admin()));
create policy helpdesk_answer_history_read on public.helpdesk_answer_history for select to authenticated
  using ((select app.is_super_admin()));
revoke all on public.helpdesk_answers, public.helpdesk_answer_history from anon;
revoke insert, update, delete on public.helpdesk_answers, public.helpdesk_answer_history from authenticated;
revoke all on public.faq_history, public.helpdesk_answers, public.helpdesk_answer_history from helpdesk_service;

-- Super Admin's content screen stays live, like the other content tables.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.helpdesk_answers;
  end if;
end;
$$;

-- ========================================================== R-04 lookup function
-- Own-data answers for signed-in app users (HDP-06 section 8). Called with the user's own token,
-- so auth.uid() is the user. Returns allow-listed fields only; "no record" and "not permitted"
-- look the same (D-013c).
create schema if not exists helpdesk_api;
revoke all on schema helpdesk_api from public;
grant usage on schema helpdesk_api to authenticated;
alter default privileges in schema helpdesk_api revoke execute on functions from public;

create or replace function helpdesk_api.lookup(kind text, event_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
  caller_role text := app.active_role();
  as_of text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  denied jsonb := jsonb_build_object('status', 'not_permitted', 'fields', '{}'::jsonb, 'asOf', as_of);
  reg record;
  result jsonb;
begin
  -- Live role and account status: suspended accounts and other events get nothing.
  if caller is null or caller_role is null or event_id is distinct from 'startup-jathara-2026' then
    return denied;
  end if;

  if kind in ('registration.status', 'pass.available') then
    select r.id, r.status, r.reference_code, r.check_in_status, r.status_updated_at
      into reg from public.registrations r where r.owner_uid = caller order by r.created_at limit 1;
    if not found then return denied; end if;
    if kind = 'registration.status' then
      result := jsonb_build_object(
        'status', reg.status, 'referenceCode', reg.reference_code,
        'checkInStatus', reg.check_in_status, 'statusUpdatedAt', reg.status_updated_at);
    else
      -- Whether a pass exists and is active; never the token.
      result := jsonb_build_object('available', coalesce(
        (select p.active from public.registration_passes p where p.registration_id = reg.id), false));
    end if;

  elsif kind = 'assistance.list' then
    result := jsonb_build_object('requests', coalesce((
      select jsonb_agg(jsonb_build_object('category', a.category, 'status', a.status, 'updatedAt', a.updated_at)
                       order by a.updated_at desc)
      from (select category, status, updated_at from public.assistance_requests
            where requester_uid = caller order by updated_at desc limit 10) a), '[]'::jsonb));

  elsif kind = 'session.next' then
    select jsonb_build_object('title', s.title, 'startAt', s.start_at, 'venueName', s.venue_name,
                              'timeConfirmed', s.time_confirmed, 'isTentative', s.is_tentative)
      into result from public.sessions s
      where s.publication_status = 'published' and s.start_at > now() order by s.start_at limit 1;
    if result is null then return denied; end if;

  else
    -- volunteer.assigned waits for the contact rules (OQ-02, OQ-08, OQ-18); unknown kinds are refused.
    return denied;
  end if;

  return jsonb_build_object('status', 'ok', 'fields', result, 'asOf', as_of);
end;
$$;
revoke execute on function helpdesk_api.lookup(text, text) from public, anon;
grant execute on function helpdesk_api.lookup(text, text) to authenticated;
