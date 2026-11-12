-- R-07 (HDP-29, CF-13): events in the database, not in code. Owner decision 7 Nov 2026: one
-- current event. Many events are stored; Super Admin marks one current and the app, the Help Desk
-- and WhatsApp follow it. Super Admin edits one event at a time (their "working event", which
-- defaults to the current one), so a next event can be prepared and published without code changes.

-- ============================================================================ events
create table public.events (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  name text not null check (char_length(name) between 3 and 120),
  organiser text not null check (char_length(organiser) between 2 and 200),
  host text not null check (char_length(host) between 2 and 200),
  -- shortcut: the app's date and time helpers are IST-only; widen this when an event outside India exists.
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  schedule_from date not null,     -- first day sessions may be published (for example a welcome dinner)
  start_date date not null,
  end_date date not null,
  pre_event_label text check (char_length(pre_event_label) <= 40),
  website_url text check (website_url ~ '^https://\S+$' and char_length(website_url) <= 300),
  registration_url text check (registration_url ~ '^https://\S+$' and char_length(registration_url) <= 300),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_current boolean not null default false,
  cloned_from text references public.events (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (schedule_from <= start_date and start_date <= end_date and end_date - schedule_from <= 31),
  check (not is_current or status = 'published')
);
create unique index events_one_current on public.events (is_current) where is_current;
create trigger events_touch before insert or update on public.events for each row execute function app.touch_row();

alter table public.events enable row level security;
create policy events_read on public.events for select to anon, authenticated
  using (status = 'published' or (select app.is_super_admin()));
revoke insert, update, delete on public.events from anon, authenticated;

-- The event Super Admin is editing; null means the current event.
alter table public.profiles add column working_event_id text references public.events (id) on delete set null;

create or replace function app.current_event_id() returns text
language sql stable security definer set search_path = public as $$
  select id from public.events where is_current
$$;

-- The event whose content the caller sees: Super Admin their working event, everyone else the current one.
create or replace function app.content_event_id() returns text
language sql stable security definer set search_path = public as $$
  select case when app.is_super_admin()
    then coalesce((select working_event_id from public.profiles where id = auth.uid()), app.current_event_id())
    else app.current_event_id() end
$$;
grant execute on function app.current_event_id(), app.content_event_id() to anon, authenticated;

-- ======================================================================== event_info
-- One row per event (was a single row 'main'). The fixed facts are copied from events by trigger.
alter table public.event_info drop constraint event_info_id_check;
alter table public.event_info add column pre_event_label text;

create or replace function app.sync_event_info() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.event_info (id, name, organiser, host, start_date, end_date, welcome_dinner_date, timezone,
                                 pre_event_label)
  values (new.id, new.name, new.organiser, new.host, new.start_date::text, new.end_date::text,
          new.schedule_from::text, new.timezone, new.pre_event_label)
  on conflict (id) do update set
    name = excluded.name, organiser = excluded.organiser, host = excluded.host,
    start_date = excluded.start_date, end_date = excluded.end_date,
    welcome_dinner_date = excluded.welcome_dinner_date, timezone = excluded.timezone,
    pre_event_label = excluded.pre_event_label, updated_at = now();
  return new;
end;
$$;
create trigger events_sync_event_info after insert or update on public.events
  for each row execute function app.sync_event_info();

-- The existing event (OS-24: 17 to 20 December 2026, welcome dinner on the 17th).
update public.event_info set id = 'startup-jathara-2026' where id = 'main';
-- Website URL: owner-stated source (OS-23).
insert into public.events (id, name, organiser, host, schedule_from, start_date, end_date, pre_event_label,
                           website_url, status, is_current)
values ('startup-jathara-2026', 'ISF Startup Jathara 2026', 'International Startup Foundation (ISF)',
        'GIET University, Gunupur, Odisha', '2026-12-17', '2026-12-18', '2026-12-20', 'Welcome dinner',
        'https://www.startupjathara.com/', 'published', true);
alter table public.event_info add constraint event_info_event_fk foreign key (id) references public.events (id) on delete cascade;

-- ============================================================= event_id on content
alter table public.sessions add column event_id text not null default app.current_event_id() references public.events (id);
alter table public.announcements add column event_id text not null default app.current_event_id() references public.events (id);
alter table public.venues add column event_id text not null default app.current_event_id() references public.events (id);

update public.faqs set event_id = 'startup-jathara-2026' where event_id is null;
alter table public.faqs
  alter column event_id set default app.current_event_id(),
  alter column event_id set not null,
  add constraint faqs_event_fk foreign key (event_id) references public.events (id);

update public.helpdesk_answers set event_id = 'startup-jathara-2026' where event_id not in (select id from public.events);
alter table public.helpdesk_answers
  alter column event_id set default app.current_event_id(),
  add constraint helpdesk_answers_event_fk foreign key (event_id) references public.events (id);

update public.assistance_requests set event_id = 'startup-jathara-2026' where event_id is null;
alter table public.assistance_requests
  alter column event_id set default app.current_event_id(),
  alter column event_id set not null,
  add constraint assistance_requests_event_fk foreign key (event_id) references public.events (id);

create index sessions_event on public.sessions (event_id);
create index announcements_event on public.announcements (event_id);
create index venues_event on public.venues (event_id);
create index faqs_event on public.faqs (event_id);

-- ============================================================ reads, per event
drop policy if exists sessions_read on public.sessions;
create policy sessions_read on public.sessions for select to anon, authenticated
  using (event_id = (select app.content_event_id())
         and (publication_status = 'published' or (select app.is_super_admin())));

drop policy if exists announcements_read on public.announcements;
create policy announcements_read on public.announcements for select to anon, authenticated
  using (
    event_id = (select app.content_event_id())
    and ((select app.is_super_admin())
         or (publication_status = 'published'
             and ('visitor' = any (audience_roles) or (select app.active_role()) = any (audience_roles))))
  );

drop policy if exists venues_read on public.venues;
create policy venues_read on public.venues for select to anon, authenticated
  using (event_id = (select app.content_event_id()) and (published or (select app.is_super_admin())));

drop policy if exists faqs_read on public.faqs;
create policy faqs_read on public.faqs for select to anon, authenticated
  using (event_id = (select app.content_event_id())
         and ((published and ('public' = any (audience) or app.helpdesk_audience() = any (audience)))
              or (select app.is_super_admin())));

drop policy if exists event_info_read on public.event_info;
create policy event_info_read on public.event_info for select to anon, authenticated
  using (id = (select app.content_event_id()));

drop policy if exists helpdesk_answers_read on public.helpdesk_answers;
create policy helpdesk_answers_read on public.helpdesk_answers for select to authenticated
  using ((select app.is_super_admin()) and event_id = (select app.content_event_id()));

-- ======================================================================== Help Desk
-- The Help Desk follows the current event (WhatsApp has no event in its messages). Its role may
-- not read public tables (HD-04); this function returns only the id.
create or replace function helpdesk.current_event_id() returns text
language sql stable security definer set search_path = public as $$
  select id from public.events where is_current
$$;
revoke execute on function helpdesk.current_event_id() from public, anon, authenticated;
grant execute on function helpdesk.current_event_id() to helpdesk_service, service_role;

-- Realtime: the app follows changes of the current event.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.events;
  end if;
end;
$$;
