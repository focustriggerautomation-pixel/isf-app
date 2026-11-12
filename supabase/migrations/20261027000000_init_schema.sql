-- ISF Startup Jathara 2026 — Supabase schema, Row Level Security and triggers.
--
-- Mirrors docs/data-model.md. Clients get role-scoped reads (RLS below) and a
-- handful of validated direct writes; every privileged or multi-step change
-- goes through the `api` Edge Function, which connects as the database owner
-- and runs each operation in one transaction with its audit entry.
--
-- Conventions: snake_case columns; user references are uuid (auth.users);
-- actor columns are text because system actors ('system', 'integration',
-- 'seed') also write; slugs (teams, sessions, venues…) are text ids.

create schema if not exists app;

-- ===================================================================== tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  email text not null default '',
  phone text,
  role text not null default 'visitor'
    check (role in ('visitor', 'volunteer', 'faculty', 'desk', 'lead', 'super_admin')),
  caps text[] not null default '{}',
  account_status text not null default 'active' check (account_status in ('active', 'suspended')),
  member_team_ids text[] not null default '{}',
  lead_team_ids text[] not null default '{}',
  faculty_team_ids text[] not null default '{}',
  pref_notifications boolean not null default true,
  pref_share_contact boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_status_idx on public.profiles (role, account_status);
create index profiles_email_idx on public.profiles (lower(email));

-- Minimal staff profile other staff may read (§13.3). Maintained by trigger.
create table public.staff_directory (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  display_name text not null,
  role text not null,
  team_ids text[] not null default '{}',
  contact_phone text,
  account_status text not null,
  listed boolean not null,
  updated_at timestamptz not null default now()
);
create index staff_directory_team_idx on public.staff_directory using gin (team_ids);

create table public.devices (
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_id text not null,
  token text not null check (char_length(token) < 4096),
  platform text not null check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

-- Server-only queue; the trigger below copies each item into recipients' inbox.
create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_uids uuid[] not null,
  type text not null,
  title text not null,
  body text not null,
  entity_type text,
  entity_id text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  sent integer not null default 0,
  failed integer not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table public.inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  outbox_id uuid references public.notification_outbox (id) on delete set null,
  type text not null,
  title text not null,
  body text not null,
  entity_type text,
  entity_id text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index inbox_user_idx on public.inbox (user_id, created_at desc);

create table public.teams (
  id text primary key,
  name text not null,
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  lead_user_ids uuid[] not null default '{}',
  faculty_coordinator_ids uuid[] not null default '{}',
  member_user_ids uuid[] not null default '{}',
  leads_can_approve_tasks boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_memberships (
  id uuid primary key default gen_random_uuid(),
  team_id text not null references public.teams (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  membership_role text not null check (membership_role in ('member', 'lead')),
  status text not null default 'active' check (status in ('active', 'ended')),
  started_at timestamptz not null default now(),
  started_by text not null,
  ended_at timestamptz,
  ended_by text,
  end_reason text
);
create index team_memberships_lookup_idx on public.team_memberships (team_id, user_id, membership_role, status);

create table public.coordinator_assignments (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('team', 'task')),
  scope_id text not null,
  team_id text not null,
  faculty_user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'ended')),
  assigned_at timestamptz not null default now(),
  assigned_by text not null,
  reason text,
  ended_at timestamptz,
  ended_by text,
  end_reason text
);
create index coordinator_assignments_scope_idx on public.coordinator_assignments (scope_type, scope_id, status);

-- ------------------------------------------------------------- registrations

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  source_system text not null,
  source_record_id text not null,
  source_updated_at timestamptz,
  source_category text,
  owner_uid uuid references public.profiles (id) on delete set null,
  full_name text not null,
  full_name_lower text not null,
  organisation text,
  category text not null,
  status text not null
    check (status in ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'waitlisted', 'cancelled')),
  status_source text not null default 'source' check (status_source in ('source', 'app')),
  status_reason text,
  status_updated_at timestamptz,
  status_updated_by text,
  check_in_status text not null default 'not_checked_in'
    check (check_in_status in ('not_checked_in', 'checked_in', 'reversed')),
  checked_in_at timestamptz,
  active_assignment_id uuid,
  active_volunteer_id uuid,
  scope_team_ids text[] not null default '{}',
  sync_status text not null default 'synced' check (sync_status in ('synced', 'conflict', 'error')),
  created_by text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Dedupe by source + source reference, never by name (§7.3).
  unique (source_system, source_record_id)
);
create index registrations_owner_idx on public.registrations (owner_uid);
create index registrations_status_idx on public.registrations (status, created_at);
create index registrations_name_idx on public.registrations (full_name_lower text_pattern_ops);
create index registrations_volunteer_idx on public.registrations (active_volunteer_id);

create table public.registration_contacts (
  registration_id uuid primary key references public.registrations (id) on delete cascade,
  email text,
  email_lower text,
  phone text,
  arrival jsonb not null default '{}'::jsonb,
  accommodation_notes text,
  accessibility_needs text,
  updated_at timestamptz not null default now()
);
create index registration_contacts_email_idx on public.registration_contacts (email_lower);

-- QR pass: an opaque random token, readable by the owner only; the server
-- looks it up by hash (§8.3).
create table public.registration_passes (
  registration_id uuid primary key references public.registrations (id) on delete cascade,
  token text not null,
  token_hash text not null unique,
  active boolean not null default true,
  issued_at timestamptz not null default now()
);

create table public.registration_history (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_uid text not null,
  actor_role text not null,
  reason text,
  at timestamptz not null default now()
);
create index registration_history_idx on public.registration_history (registration_id, at);

create table public.checkins (
  registration_id uuid primary key references public.registrations (id) on delete cascade,
  owner_uid uuid,
  status text not null check (status in ('checked_in', 'reversed')),
  method text not null check (method in ('qr', 'manual')),
  checked_in_at timestamptz not null,
  checked_in_by text not null,
  reversed_at timestamptz,
  reversed_by text,
  reversal_reason text,
  check_in_count integer not null default 1,
  scope_team_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.checkin_events (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  type text not null,
  actor_uid text not null,
  method text,
  reason text,
  at timestamptz not null default now()
);

-- Visitor ↔ volunteer assignments (§6.3). Ended, never deleted.
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  visitor_uid uuid,
  visitor_name text not null,
  volunteer_user_id uuid not null references public.profiles (id),
  volunteer_name text not null,
  volunteer_contact_phone text,
  volunteer_team_ids text[] not null default '{}',
  visitor_contact_phone text,
  status text not null default 'active' check (status in ('active', 'ended')),
  assigned_at timestamptz not null default now(),
  assigned_by text not null,
  reason text,
  ended_at timestamptz,
  ended_by text,
  end_reason text
);
create index assignments_registration_idx on public.assignments (registration_id, status);
create index assignments_volunteer_idx on public.assignments (volunteer_user_id, status);
create index assignments_visitor_idx on public.assignments (visitor_uid, status);

create table public.assistance_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('assistance', 'incident', 'staffing')),
  requester_uid uuid not null,
  requester_role text not null,
  requester_name text not null,
  registration_id uuid,
  team_id text not null,
  for_team_id text,
  category text not null,
  description text not null,
  priority text not null check (priority in ('normal', 'high', 'urgent')),
  status text not null
    check (status in ('open', 'acknowledged', 'in_progress', 'escalated', 'resolved', 'cancelled')),
  assigned_volunteer_id uuid,
  escalated_to_faculty_id uuid,
  escalation_reason text,
  resolution text,
  operation_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text
);
create index assistance_requester_idx on public.assistance_requests (requester_uid, created_at desc);
create index assistance_team_idx on public.assistance_requests (team_id, created_at desc);
create index assistance_volunteer_idx on public.assistance_requests (assigned_volunteer_id, created_at desc);
create index assistance_escalated_idx on public.assistance_requests (escalated_to_faculty_id, created_at desc);
create index assistance_staffing_idx on public.assistance_requests (kind, for_team_id, status);

create table public.assistance_updates (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.assistance_requests (id) on delete cascade,
  action text not null,
  previous_status text,
  new_status text,
  actor_uid text not null,
  actor_role text not null,
  note text,
  at timestamptz not null default now()
);
create index assistance_updates_idx on public.assistance_updates (request_id, at);

-- ------------------------------------------------------------------ workforce

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  team_id text not null references public.teams (id),
  venue_id text,
  location_text text,
  priority text not null check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null
    check (status in ('draft', 'assigned', 'accepted', 'in_progress', 'blocked', 'submitted', 'completed', 'cancelled')),
  requires_acknowledgement boolean not null default false,
  requires_review boolean not null default true,
  start_at timestamptz,
  due_at timestamptz,
  responsible_faculty_id uuid,
  responsible_faculty_name text,
  assignee_ids uuid[] not null default '{}',
  blocked_reason text,
  review_note text,
  submission jsonb,
  created_by text not null,
  completed_at timestamptz,
  overdue_notified_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_team_status_idx on public.tasks (team_id, status, due_at);
create index tasks_status_due_idx on public.tasks (status, due_at);
create index tasks_assignees_idx on public.tasks using gin (assignee_ids);
create index tasks_faculty_idx on public.tasks (responsible_faculty_id);

create table public.task_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  action text not null,
  previous_status text,
  new_status text,
  actor_uid text not null,
  actor_role text not null,
  comment text,
  at timestamptz not null default now()
);
create index task_history_idx on public.task_history (task_id, at);

create table public.task_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  team_id text not null,
  volunteer_user_id uuid not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  assigned_by text not null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by text,
  end_reason text
);
create index task_assignments_idx on public.task_assignments (task_id, status);
create index task_assignments_volunteer_idx on public.task_assignments (volunteer_user_id, team_id, status);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  team_id text not null references public.teams (id),
  title text not null,
  venue_id text,
  location_text text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  assignee_ids uuid[] not null default '{}',
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  notes text,
  created_by text not null,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index shifts_team_idx on public.shifts (team_id, start_at);
create index shifts_status_idx on public.shifts (status, start_at);
create index shifts_assignees_idx on public.shifts using gin (assignee_ids);

create table public.attendance (
  shift_id uuid not null references public.shifts (id) on delete cascade,
  user_id uuid not null,
  team_id text not null,
  status text not null check (status in ('checked_in', 'checked_out', 'absent')),
  check_in_at timestamptz,
  check_out_at timestamptz,
  recorded_by text not null,
  method text not null check (method in ('self', 'staff')),
  operation_id text,
  -- Device time for offline check-ins (reference only; check_in_at is server time).
  client_recorded_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (shift_id, user_id)
);
create index attendance_team_idx on public.attendance (team_id);

-- ----------------------------------------------------------- event content

create table public.venues (
  id text primary key,
  name text not null check (char_length(name) between 2 and 120),
  building text check (char_length(building) <= 120),
  room text check (char_length(room) <= 60),
  address text check (char_length(address) <= 300),
  coordinates jsonb,
  accessibility_notes text check (char_length(accessibility_notes) <= 500),
  is_confirmed boolean not null default false,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.faqs (
  id text primary key,
  question text not null check (char_length(question) between 5 and 200),
  answer text not null check (char_length(answer) between 2 and 2000),
  sort_order integer not null default 0,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.event_info (
  id text primary key check (id = 'main'),
  name text not null check (char_length(name) between 3 and 120),
  organiser text not null,
  host text not null,
  start_date text not null,
  end_date text not null,
  welcome_dinner_date text not null,
  timezone text not null,
  summary text not null default '' check (char_length(summary) <= 4000),
  travel_info text,
  accommodation_info text,
  helpdesk_contacts jsonb not null default '[]'::jsonb
    check (jsonb_typeof(helpdesk_contacts) = 'array' and jsonb_array_length(helpdesk_contacts) <= 20),
  updated_at timestamptz not null default now()
);

create table public.sessions (
  id text primary key,
  title text not null,
  description text not null default '',
  start_at timestamptz not null,
  end_at timestamptz not null,
  time_confirmed boolean not null default false,
  venue_id text,
  venue_name text,
  track text,
  is_tentative boolean not null default true,
  publication_status text not null default 'published' check (publication_status in ('published', 'withdrawn')),
  version integer not null default 1,
  published_at timestamptz not null default now(),
  published_by text not null,
  updated_at timestamptz not null default now()
);
create index sessions_published_idx on public.sessions (publication_status, start_at);

create table public.session_history (
  session_id text not null references public.sessions (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('published', 'updated', 'withdrawn')),
  snapshot jsonb not null,
  reason text,
  actor_uid text not null,
  at timestamptz not null default now(),
  primary key (session_id, version)
);

-- Drafts: Super Admin only; status is pinned so writing a draft can never publish it (§15.1).
create table public.session_drafts (
  id text primary key,
  title text not null check (char_length(title) between 3 and 140),
  description text not null default '' check (char_length(description) <= 2000),
  start_at timestamptz not null,
  end_at timestamptz not null,
  time_confirmed boolean not null default false,
  venue_id text,
  track text check (char_length(track) <= 60),
  is_tentative boolean not null default true,
  status text not null default 'draft' check (status = 'draft'),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);

create table public.announcements (
  id text primary key,
  title text not null,
  body text not null,
  audience_roles text[] not null,
  priority text not null default 'normal' check (priority in ('normal', 'important')),
  publication_status text not null default 'published' check (publication_status in ('published', 'withdrawn')),
  version integer not null default 1,
  published_at timestamptz not null default now(),
  published_by text not null,
  created_by text not null,
  updated_at timestamptz not null default now()
);
create index announcements_published_idx on public.announcements (publication_status, published_at desc);

create table public.announcement_history (
  announcement_id text not null references public.announcements (id) on delete cascade,
  version integer not null,
  action text not null check (action in ('published', 'updated', 'withdrawn')),
  snapshot jsonb not null,
  reason text,
  actor_uid text not null,
  at timestamptz not null default now(),
  primary key (announcement_id, version)
);

create table public.announcement_drafts (
  id text primary key,
  title text not null check (char_length(title) between 3 and 120),
  body text not null check (char_length(body) between 3 and 4000),
  audience_roles text[] not null check (
    cardinality(audience_roles) > 0
    and audience_roles <@ array['visitor', 'volunteer', 'faculty', 'desk', 'lead', 'super_admin']
  ),
  priority text not null default 'normal' check (priority in ('normal', 'important')),
  status text not null default 'draft' check (status = 'draft'),
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------- trusted records

-- Append-only audit trail (§13.4): readable by Super Admin, writable by no client.
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_uid text not null,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  result text not null default 'success' check (result in ('success', 'denied', 'error')),
  correlation_id text,
  details jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index audit_logs_at_idx on public.audit_logs (at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, at desc);
create index audit_logs_action_idx on public.audit_logs (action, entity_id);

create table public.idempotency_keys (
  key text primary key,
  operation text not null,
  uid text not null,
  result jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table public.integration_jobs (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('csv', 'api')),
  source_system text not null,
  started_by text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('running', 'completed', 'completed_with_errors', 'failed')),
  totals jsonb not null default '{}'::jsonb,
  errors jsonb not null default '[]'::jsonb
);

create table public.export_jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  requested_by text not null,
  requested_by_role text not null,
  row_count integer not null,
  truncated boolean not null default false,
  reason text,
  created_at timestamptz not null default now()
);

-- ============================================================ helper functions
-- SECURITY DEFINER so policies can read the caller's live profile without
-- recursing into profiles' own RLS. A suspended account resolves to no role,
-- so it loses access immediately (fail closed).

create or replace function app.active_role() returns text
language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.account_status = 'active'
$$;

create or replace function app.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app.active_role() = 'super_admin', false)
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app.active_role() in ('volunteer', 'faculty', 'desk', 'lead', 'super_admin'), false)
$$;

create or replace function app.has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app.active_role() = r, false)
$$;

create or replace function app.lead_of(team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active' and p.role = 'lead' and team = any (p.lead_team_ids)
  )
$$;

create or replace function app.faculty_of(team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active' and p.role = 'faculty' and team = any (p.faculty_team_ids)
  )
$$;

create or replace function app.member_of(team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active' and p.role <> 'visitor'
      and (team = any (p.member_team_ids) or team = any (p.lead_team_ids))
  )
$$;

create or replace function app.supervises(team text) returns boolean
language sql stable security definer set search_path = public as $$
  select app.lead_of(team) or app.faculty_of(team)
$$;

-- Lead/faculty scope over a list of team IDs (registrations, assignments).
create or replace function app.in_scope(teams text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
      and ((p.role = 'lead' and teams && p.lead_team_ids) or (p.role = 'faculty' and teams && p.faculty_team_ids))
  )
$$;

create or replace function app.can_read_task(t_team text, t_assignees uuid[], t_faculty uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select app.is_super_admin()
    or (app.is_staff() and auth.uid() = any (t_assignees))
    or app.supervises(t_team)
    or (app.has_role('faculty') and t_faculty = auth.uid())
$$;

create or replace function app.can_read_task_id(task uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tasks t
    where t.id = task and app.can_read_task(t.team_id, t.assignee_ids, t.responsible_faculty_id)
  )
$$;

create or replace function app.can_read_assistance(
  r_requester uuid, r_volunteer uuid, r_faculty uuid, r_team text
) returns boolean
language sql stable security definer set search_path = public as $$
  select app.is_super_admin()
    or (auth.uid() is not null and r_requester = auth.uid())
    or (app.is_staff() and r_volunteer = auth.uid())
    or (app.has_role('faculty') and r_faculty = auth.uid())
    or app.supervises(r_team)
    or (app.has_role('desk') and r_team = 'registration')
$$;

create or replace function app.owns_registration(reg uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.registrations r where r.id = reg and r.owner_uid = auth.uid())
$$;

grant usage on schema app to anon, authenticated;
grant execute on all functions in schema app to anon, authenticated;

-- ================================================================== triggers

-- Every new sign-up becomes a visitor; roles are only ever granted by the
-- `api` function (setUserRole / inviteUser).
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, ''), '@', 1), 'Visitor')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- Keep the staff directory in step with the private profile. Visitors are
-- delisted rather than deleted; contact numbers are shared only by roles that
-- coordinate (or when the person opted in).
create or replace function app.sync_staff_directory() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_listed boolean := new.role <> 'visitor';
  share boolean := is_listed and (new.role in ('lead', 'faculty', 'desk', 'super_admin') or new.pref_share_contact);
begin
  insert into public.staff_directory as s (user_id, display_name, role, team_ids, contact_phone, account_status, listed, updated_at)
  values (
    new.id,
    new.display_name,
    new.role,
    array(select distinct unnest(new.member_team_ids || new.lead_team_ids || new.faculty_team_ids)),
    case when share then new.phone end,
    new.account_status,
    is_listed,
    now()
  )
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    role = excluded.role,
    team_ids = excluded.team_ids,
    contact_phone = excluded.contact_phone,
    account_status = excluded.account_status,
    listed = excluded.listed,
    updated_at = now();
  return new;
end;
$$;

create trigger profiles_sync_staff_directory
  after insert or update on public.profiles
  for each row execute function app.sync_staff_directory();

-- Deliver each outbox item to the recipients' inbox in the same transaction
-- as the change it reports. Push delivery (optional) is the `push` function.
create or replace function app.fan_out_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.inbox (user_id, outbox_id, type, title, body, entity_type, entity_id, created_at)
  select distinct r, new.id, new.type, new.title, new.body, new.entity_type, new.entity_id, new.created_at
  from unnest(new.recipient_uids) as r
  where r is not null and exists (select 1 from public.profiles p where p.id = r);
  return new;
end;
$$;

create trigger notification_outbox_fan_out
  after insert on public.notification_outbox
  for each row execute function app.fan_out_notification();

-- Server-set timestamps and authorship on client-written rows.
create or replace function app.touch_row() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function app.touch_draft() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;

create or replace function app.touch_inbox_read() returns trigger
language plpgsql as $$
begin
  if new.read_at is not null and new.read_at is distinct from old.read_at then
    new.read_at := now();
  end if;
  return new;
end;
$$;

create trigger venues_touch before insert or update on public.venues for each row execute function app.touch_row();
create trigger faqs_touch before insert or update on public.faqs for each row execute function app.touch_row();
create trigger event_info_touch before insert or update on public.event_info for each row execute function app.touch_row();
create trigger devices_touch before insert or update on public.devices for each row execute function app.touch_row();
create trigger session_drafts_touch before insert or update on public.session_drafts
  for each row execute function app.touch_draft();
create trigger announcement_drafts_touch before insert or update on public.announcement_drafts
  for each row execute function app.touch_draft();
create trigger inbox_touch_read before update on public.inbox for each row execute function app.touch_inbox_read();

-- ======================================================= row level security

alter table public.profiles enable row level security;
alter table public.staff_directory enable row level security;
alter table public.devices enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.inbox enable row level security;
alter table public.teams enable row level security;
alter table public.team_memberships enable row level security;
alter table public.coordinator_assignments enable row level security;
alter table public.registrations enable row level security;
alter table public.registration_contacts enable row level security;
alter table public.registration_passes enable row level security;
alter table public.registration_history enable row level security;
alter table public.checkins enable row level security;
alter table public.checkin_events enable row level security;
alter table public.assignments enable row level security;
alter table public.assistance_requests enable row level security;
alter table public.assistance_updates enable row level security;
alter table public.tasks enable row level security;
alter table public.task_history enable row level security;
alter table public.task_assignments enable row level security;
alter table public.shifts enable row level security;
alter table public.attendance enable row level security;
alter table public.venues enable row level security;
alter table public.faqs enable row level security;
alter table public.event_info enable row level security;
alter table public.sessions enable row level security;
alter table public.session_history enable row level security;
alter table public.session_drafts enable row level security;
alter table public.announcements enable row level security;
alter table public.announcement_history enable row level security;
alter table public.announcement_drafts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.integration_jobs enable row level security;
alter table public.export_jobs enable row level security;

-- Tables without a policy for an operation deny it. notification_outbox and
-- idempotency_keys have no policies at all: server only.

-- --------------------------------------------------------------- identity
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or (select app.is_super_admin()));

create policy staff_directory_read on public.staff_directory for select to authenticated
  using (user_id = auth.uid() or (select app.is_super_admin()) or ((select app.is_staff()) and listed));

create policy devices_owner on public.devices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy inbox_read on public.inbox for select to authenticated using (user_id = auth.uid());
create policy inbox_mark_read on public.inbox for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Only read_at may change (column privilege below).

create policy teams_read on public.teams for select to authenticated
  using ((select app.is_super_admin()) or app.member_of(id) or app.supervises(id));

create policy team_memberships_read on public.team_memberships for select to authenticated
  using ((select app.is_super_admin()) or ((select app.is_staff()) and user_id = auth.uid()) or app.supervises(team_id));

create policy coordinator_assignments_read on public.coordinator_assignments for select to authenticated
  using (
    (select app.is_super_admin())
    or ((select app.has_role('faculty')) and faculty_user_id = auth.uid())
    or app.lead_of(team_id)
  );

-- --------------------------------------------------------- registrations
create policy registrations_read on public.registrations for select to authenticated
  using (
    (select app.is_super_admin())
    or (select app.has_role('desk'))
    or owner_uid = auth.uid()
    or ((select app.active_role()) in ('volunteer', 'lead') and active_volunteer_id = auth.uid())
    or app.in_scope(scope_team_ids)
  );

-- contact = owner, desk, Super Admin; pass (QR token) = owner only (§8.3).
create policy registration_contacts_read on public.registration_contacts for select to authenticated
  using ((select app.is_super_admin()) or (select app.has_role('desk')) or app.owns_registration(registration_id));

create policy registration_passes_read on public.registration_passes for select to authenticated
  using (app.owns_registration(registration_id));

create policy registration_history_read on public.registration_history for select to authenticated
  using ((select app.is_super_admin()) or (select app.has_role('desk')));

create policy checkins_read on public.checkins for select to authenticated
  using (
    (select app.is_super_admin())
    or (select app.has_role('desk'))
    or owner_uid = auth.uid()
    or app.in_scope(scope_team_ids)
  );

create policy checkin_events_read on public.checkin_events for select to authenticated
  using ((select app.is_super_admin()) or (select app.has_role('desk')));

-- A volunteer reads only their own assignments, and only while they still hold a staff role (§17.3).
create policy assignments_read on public.assignments for select to authenticated
  using (
    (select app.is_super_admin())
    or (select app.has_role('desk'))
    or visitor_uid = auth.uid()
    or ((select app.active_role()) in ('volunteer', 'lead') and volunteer_user_id = auth.uid())
    or app.in_scope(volunteer_team_ids)
  );

create policy assistance_read on public.assistance_requests for select to authenticated
  using (app.can_read_assistance(requester_uid, assigned_volunteer_id, escalated_to_faculty_id, team_id));

create policy assistance_updates_read on public.assistance_updates for select to authenticated
  using (exists (
    select 1 from public.assistance_requests r
    where r.id = request_id
      and app.can_read_assistance(r.requester_uid, r.assigned_volunteer_id, r.escalated_to_faculty_id, r.team_id)
  ));

-- ------------------------------------------------------------- workforce
create policy tasks_read on public.tasks for select to authenticated
  using (app.can_read_task(team_id, assignee_ids, responsible_faculty_id));

create policy task_history_read on public.task_history for select to authenticated
  using (app.can_read_task_id(task_id));

create policy task_assignments_read on public.task_assignments for select to authenticated
  using ((select app.is_super_admin()) or ((select app.is_staff()) and volunteer_user_id = auth.uid()) or app.supervises(team_id));

create policy shifts_read on public.shifts for select to authenticated
  using ((select app.is_super_admin()) or ((select app.is_staff()) and auth.uid() = any (assignee_ids)) or app.supervises(team_id));

create policy attendance_read on public.attendance for select to authenticated
  using ((select app.is_super_admin()) or ((select app.is_staff()) and user_id = auth.uid()) or app.supervises(team_id));

-- ----------------------------------------------------------- event content
-- Published content is public event information (§4 row 1), even signed out.
create policy sessions_read on public.sessions for select to anon, authenticated
  using (publication_status = 'published' or (select app.is_super_admin()));

create policy session_history_read on public.session_history for select to authenticated
  using ((select app.is_super_admin()));

create policy announcements_read on public.announcements for select to anon, authenticated
  using (
    (select app.is_super_admin())
    or (publication_status = 'published'
        and ('visitor' = any (audience_roles) or (select app.active_role()) = any (audience_roles)))
  );

create policy announcement_history_read on public.announcement_history for select to authenticated
  using ((select app.is_super_admin()));

create policy venues_read on public.venues for select to anon, authenticated
  using (published or (select app.is_super_admin()));
create policy venues_insert on public.venues for insert to authenticated with check ((select app.is_super_admin()));
create policy venues_update on public.venues for update to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));

create policy faqs_read on public.faqs for select to anon, authenticated
  using (published or (select app.is_super_admin()));
create policy faqs_insert on public.faqs for insert to authenticated with check ((select app.is_super_admin()));
create policy faqs_update on public.faqs for update to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));

create policy event_info_read on public.event_info for select to anon, authenticated using (true);
create policy event_info_insert on public.event_info for insert to authenticated with check ((select app.is_super_admin()));
create policy event_info_update on public.event_info for update to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));

create policy session_drafts_admin on public.session_drafts for all to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()) and updated_by = auth.uid());

create policy announcement_drafts_admin on public.announcement_drafts for all to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()) and updated_by = auth.uid());

-- ---------------------------------------------------------- trusted records
create policy audit_logs_read on public.audit_logs for select to authenticated using ((select app.is_super_admin()));
create policy integration_jobs_read on public.integration_jobs for select to authenticated
  using ((select app.is_super_admin()));
create policy export_jobs_read on public.export_jobs for select to authenticated using ((select app.is_super_admin()));

-- ============================================================ privileges
-- Supabase grants table privileges to anon/authenticated by default and RLS
-- decides; these narrow what a client could ever write even if a policy were
-- added by mistake.
revoke insert, update, delete on all tables in schema public from anon;
revoke insert, update, delete on
  public.profiles, public.staff_directory, public.notification_outbox, public.teams, public.team_memberships,
  public.coordinator_assignments, public.registrations, public.registration_contacts, public.registration_passes,
  public.registration_history, public.checkins, public.checkin_events, public.assignments, public.assistance_requests,
  public.assistance_updates, public.tasks, public.task_history, public.task_assignments, public.shifts,
  public.attendance, public.sessions, public.session_history, public.announcements, public.announcement_history,
  public.audit_logs, public.idempotency_keys, public.integration_jobs, public.export_jobs
from authenticated;
revoke delete on public.venues, public.faqs, public.event_info, public.inbox from authenticated;
revoke insert, update on public.inbox from authenticated;
grant update (read_at) on public.inbox to authenticated;
revoke all on public.notification_outbox, public.idempotency_keys from anon, authenticated;

-- ================================================================== storage
-- Task evidence photos: uploaded by an assignee into
-- taskEvidence/{taskId}/{uid}/…, readable by anyone who can read the task.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 10485760, array['image/*'])
on conflict (id) do nothing;

create policy evidence_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = 'taskEvidence'
    and (storage.foldername(name))[3] = auth.uid()::text
    and (select app.is_staff())
    and exists (
      select 1 from public.tasks t
      where t.id::text = (storage.foldername(name))[2] and auth.uid() = any (t.assignee_ids)
    )
  );

create policy evidence_read on storage.objects for select to authenticated
  using (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = 'taskEvidence'
    and exists (
      select 1 from public.tasks t
      where t.id::text = (storage.foldername(name))[2]
        and app.can_read_task(t.team_id, t.assignee_ids, t.responsible_faculty_id)
    )
  );

-- ================================================================= realtime
-- Tables the app listens to. RLS applies to every change event.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.profiles, public.staff_directory, public.inbox, public.teams, public.team_memberships,
      public.registrations, public.registration_contacts, public.registration_passes, public.registration_history,
      public.checkins, public.assignments, public.assistance_requests, public.assistance_updates, public.tasks,
      public.task_history, public.shifts, public.attendance, public.venues, public.faqs, public.event_info,
      public.sessions, public.session_drafts, public.announcements, public.announcement_drafts,
      public.audit_logs, public.export_jobs;
  end if;
end;
$$;
