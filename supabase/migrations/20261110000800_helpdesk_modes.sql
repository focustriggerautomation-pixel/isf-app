-- Phase 9 (HDP-31, event days): Help Desk running modes (HDP-11 section 4). The event-day playbooks
-- P4 and P6 (HDP-23) and FM-13 tell the on-call team to switch the Help Desk to "predefined only"
-- or "contacts only"; until now there was no switch. The mode lives here rather than in the pack so
-- it applies within 30 seconds without a content publish, pack build and activation, and so it
-- still works while publishing is broken. Every change is written through the api (Super Admin,
-- reason required, audited); the Help Desk only reads it.
create table helpdesk.runtime_modes (
  event_id text primary key,
  mode text not null default 'normal' check (mode in ('normal', 'predefined_only', 'contacts_only')),
  reason text not null check (char_length(reason) between 3 and 500),
  set_by text,
  set_at timestamptz not null default now()
);
alter table helpdesk.runtime_modes enable row level security;
revoke all on helpdesk.runtime_modes from public, anon, authenticated;
grant select on helpdesk.runtime_modes to helpdesk_service;
grant select, insert, update, delete on helpdesk.runtime_modes to service_role;
create policy service_read on helpdesk.runtime_modes for select to helpdesk_service using (true);

-- The mode of every event that has one, for the admin screens (the api reads it as service_role).
-- No row means `normal`: a missing row is never an outage.
comment on table helpdesk.runtime_modes is
  'Help Desk running mode per event (HDP-11 section 4). No row means normal.';
