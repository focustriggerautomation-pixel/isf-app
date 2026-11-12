-- R-08 (HDP-29, OS-19, HQ-05 answered by the owner on 7 Nov 2026): the roles the team adds, each
-- mapped to its Help Desk audience (HDP-02 section 3), and a content-approver capability.
--   startup  (startup / exhibitor) -> audience 'attendee' (participant, like a visitor)
--   jury                           -> audience 'jury'     (published judging process only; never scores)
--   speaker  (speaker / mentor)    -> audience 'speaker'  (their published sessions)
-- None of them is staff. Capability 'approveHelpdeskContent' lets named staff publish FAQs and Help
-- Desk answers (HQ-09 names who holds it).

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('visitor', 'volunteer', 'faculty', 'desk', 'lead', 'super_admin', 'startup', 'jury', 'speaker'));

alter table public.announcement_drafts drop constraint announcement_drafts_audience_roles_check;
alter table public.announcement_drafts add constraint announcement_drafts_audience_roles_check
  check (cardinality(audience_roles) > 0 and audience_roles <@
    array['visitor', 'volunteer', 'faculty', 'desk', 'lead', 'super_admin', 'startup', 'jury', 'speaker']);

alter table public.faqs drop constraint faqs_audience_check;
alter table public.faqs add constraint faqs_audience_check
  check (cardinality(audience) > 0 and audience <@ array['public', 'attendee', 'volunteer', 'staff', 'jury', 'speaker']);
alter table public.helpdesk_answers drop constraint helpdesk_answers_audience_check;
alter table public.helpdesk_answers add constraint helpdesk_answers_audience_check
  check (cardinality(audience) > 0 and audience <@ array['public', 'attendee', 'volunteer', 'staff', 'jury', 'speaker']);

-- Staff are the five staff roles, not "anyone who is not a visitor" (the new roles are not staff).
create or replace function app.is_staff_role(r text) returns boolean
language sql immutable as $$
  select r in ('volunteer', 'faculty', 'desk', 'lead', 'super_admin')
$$;

create or replace function app.member_of(team text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active' and app.is_staff_role(p.role)
      and (team = any (p.member_team_ids) or team = any (p.lead_team_ids))
  )
$$;

create or replace function app.sync_staff_directory() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_listed boolean := app.is_staff_role(new.role);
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

create or replace function app.helpdesk_audience() returns text
language sql stable security definer set search_path = public as $$
  select case app.active_role()
    when 'visitor' then 'attendee'
    when 'startup' then 'attendee'
    when 'jury' then 'jury'
    when 'speaker' then 'speaker'
    when 'volunteer' then 'volunteer'
    when 'faculty' then 'staff' when 'desk' then 'staff' when 'lead' then 'staff' when 'super_admin' then 'staff'
    else 'public'
  end
$$;

-- Content approvers (capability) read drafts of the content they may publish, for the current event.
create or replace function app.has_cap(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.account_status = 'active' and c = any (p.caps)
  )
$$;
grant execute on function app.is_staff_role(text), app.has_cap(text) to anon, authenticated;

drop policy if exists faqs_read on public.faqs;
create policy faqs_read on public.faqs for select to anon, authenticated
  using (event_id = (select app.content_event_id())
         and ((published and ('public' = any (audience) or app.helpdesk_audience() = any (audience)))
              or (select app.is_super_admin())
              or (select app.has_cap('approveHelpdeskContent'))));

drop policy if exists helpdesk_answers_read on public.helpdesk_answers;
create policy helpdesk_answers_read on public.helpdesk_answers for select to authenticated
  using (((select app.is_super_admin()) or (select app.has_cap('approveHelpdeskContent')))
         and event_id = (select app.content_event_id()));
