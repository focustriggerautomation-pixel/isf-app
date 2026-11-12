-- Jury evaluation panel.
--
-- A new `jury` role for invited judges. Super Admins set up evaluation rounds
-- (for example "Pitch round 1", "Finals"), each with weighted scoring
-- criteria, the startups to be judged and the jury panel. Jurors score each
-- startup in an open round; they see only their own scores. Every write goes
-- through the `api` Edge Function (no client writes), which checks the round
-- is open, the juror is on its panel and each mark is within range.

-- ==================================================================== roles

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('visitor', 'volunteer', 'faculty', 'desk', 'lead', 'super_admin', 'jury'));

alter table public.announcement_drafts drop constraint if exists announcement_drafts_audience_roles_check;
alter table public.announcement_drafts add constraint announcement_drafts_audience_roles_check check (
  cardinality(audience_roles) > 0
  and audience_roles <@ array['visitor', 'volunteer', 'faculty', 'desk', 'lead', 'super_admin', 'jury']
);

-- Jurors are not event staff: they hold no team, task or helpdesk access.
create or replace function app.member_of(team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
      and p.role in ('volunteer', 'faculty', 'desk', 'lead', 'super_admin')
      and (team = any (p.member_team_ids) or team = any (p.lead_team_ids))
  )
$$;

-- Jurors are kept out of the staff directory, like visitors.
create or replace function app.sync_staff_directory() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_listed boolean := new.role not in ('visitor', 'jury');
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

-- =================================================================== tables

create table public.jury_rounds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  -- draft: being set up (criteria can change); open: jurors score; closed: scoring locked.
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  juror_ids uuid[] not null default '{}',
  opened_at timestamptz,
  closed_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);
create index jury_rounds_jurors_idx on public.jury_rounds using gin (juror_ids);

-- Weighted criteria; weights are percentages that must add up to 100 before a round opens.
create table public.jury_criteria (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.jury_rounds (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  description text not null default '' check (char_length(description) <= 300),
  max_score integer not null default 10 check (max_score between 1 and 100),
  weight integer not null check (weight between 1 and 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jury_criteria_round_idx on public.jury_criteria (round_id, sort_order);

-- The startups (or teams) judged in a round.
create table public.jury_entries (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.jury_rounds (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  team_names text not null default '' check (char_length(team_names) <= 300),
  sector text not null default '' check (char_length(sector) <= 80),
  summary text not null default '' check (char_length(summary) <= 1000),
  pitch_order integer,
  registration_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jury_entries_round_idx on public.jury_entries (round_id, pitch_order, name);

-- One juror's evaluation of one entry. `marks` maps criterion id → mark.
create table public.jury_scores (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.jury_rounds (id) on delete cascade,
  entry_id uuid not null references public.jury_entries (id) on delete cascade,
  juror_id uuid not null references public.profiles (id) on delete cascade,
  marks jsonb not null default '{}'::jsonb check (jsonb_typeof(marks) = 'object'),
  comment text not null default '' check (char_length(comment) <= 2000),
  -- draft: saved, still editable; submitted: final until an admin reopens it;
  -- conflict: the juror declared a conflict of interest and does not score this entry.
  status text not null default 'draft' check (status in ('draft', 'submitted', 'conflict')),
  conflict_reason text check (char_length(conflict_reason) <= 300),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (entry_id, juror_id)
);
create index jury_scores_round_idx on public.jury_scores (round_id, juror_id);

-- =========================================================== access helpers

-- The caller is an active juror on the round's panel and the round is not a draft.
create or replace function app.on_jury_panel(round uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.jury_rounds r
    join public.profiles p on p.id = auth.uid()
    where r.id = round and r.status <> 'draft' and auth.uid() = any (r.juror_ids)
      and p.account_status = 'active' and p.role = 'jury'
  )
$$;
grant execute on function app.on_jury_panel(uuid) to authenticated;

-- ================================================================ policies

alter table public.jury_rounds enable row level security;
alter table public.jury_criteria enable row level security;
alter table public.jury_entries enable row level security;
alter table public.jury_scores enable row level security;

create policy jury_rounds_read on public.jury_rounds for select to authenticated
  using ((select app.is_super_admin()) or app.on_jury_panel(id));

create policy jury_criteria_read on public.jury_criteria for select to authenticated
  using ((select app.is_super_admin()) or app.on_jury_panel(round_id));

create policy jury_entries_read on public.jury_entries for select to authenticated
  using ((select app.is_super_admin()) or app.on_jury_panel(round_id));

-- Jurors see only their own scores; results are for Super Admins.
create policy jury_scores_read on public.jury_scores for select to authenticated
  using ((select app.is_super_admin()) or (juror_id = auth.uid() and app.on_jury_panel(round_id)));

revoke insert, update, delete on public.jury_rounds, public.jury_criteria, public.jury_entries, public.jury_scores
  from anon, authenticated;
revoke select on public.jury_rounds, public.jury_criteria, public.jury_entries, public.jury_scores from anon;

-- ================================================================ realtime

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.jury_rounds, public.jury_criteria, public.jury_entries, public.jury_scores;
  end if;
end;
$$;
