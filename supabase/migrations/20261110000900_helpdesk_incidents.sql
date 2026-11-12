-- Phase 9 (HDP-31, event days): the incident log, the phase's exit criterion. One row per incident
-- the on-call team handles during the event (HDP-23 section 3 playbooks P1 to P7), with the trace
-- ID that started it, what fixed it, and the blameless review written within 3 days (section 4).
-- No message text and no personal data: a trace ID, codes and the team's own notes (HDP-18).
create table public.helpdesk_incidents (
  id uuid primary key default gen_random_uuid(),
  event_id text not null references public.events (id) on delete cascade,
  -- The playbook that fits, or `other` when none does.
  playbook text not null check (playbook in ('P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'other')),
  severity text not null check (severity in ('minor', 'major', 'critical')),
  status text not null default 'open' check (status in ('open', 'resolved', 'reviewed')),
  summary text not null check (char_length(summary) between 3 and 200),
  -- What the on-call team saw, did and changed; appended to as the incident runs.
  detail text not null default '' check (char_length(detail) <= 5000),
  -- The Help Desk trace ID the report came with (HDP-24), when there is one.
  trace_id text check (trace_id ~ '^[A-Za-z0-9._-]{8,64}$'),
  pack_version integer,
  mode_used text check (mode_used in ('normal', 'predefined_only', 'contacts_only')),
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  -- HDP-23 section 4: what happened, how it was found, what fixed it, what to change.
  review text check (char_length(review) <= 5000),
  reviewed_at timestamptz,
  opened_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (status <> 'open' or resolved_at is null),
  check (status <> 'resolved' or resolved_at is not null),
  check (status <> 'reviewed' or (resolved_at is not null and review is not null and reviewed_at is not null))
);
create index helpdesk_incidents_event on public.helpdesk_incidents (event_id, started_at desc);

alter table public.helpdesk_incidents enable row level security;
-- Read by the people who run the Help Desk (Super Admin and the content approvers, HQ-17); written
-- only through the api, so every change is audited.
create policy helpdesk_incidents_read on public.helpdesk_incidents for select to authenticated
  using ((select app.is_super_admin()) or (select app.has_cap('approveHelpdeskContent')));
revoke insert, update, delete on public.helpdesk_incidents from anon, authenticated;
