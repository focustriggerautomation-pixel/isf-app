-- AI Help Desk, HQ-29 rule 4 (approved by the owner on 7 Nov 2026): a handover that is never closed
-- has its content hard-deleted 7 days after it was opened.
-- The 15-minute job (`helpdesk-wa-takeover-purge`, migration 20261109000000) now also takes any
-- takeover still open 6 days 23 hours after `requested_at`: it closes it with reason 'expired'
-- (no staff member; the bot answers again) and deletes its messages, number hash and encrypted
-- number in the same statement, so content never outlives 7 days. Rules 1 to 3 are unchanged.

alter table helpdesk.wa_takeovers drop constraint wa_takeovers_close_reason_check;
alter table helpdesk.wa_takeovers add constraint wa_takeovers_close_reason_check
  check (close_reason in ('resolved', 'no_reply', 'not_needed', 'other', 'expired'));

create or replace function helpdesk.wa_takeover_purge() returns integer
language plpgsql security definer set search_path = helpdesk as $$
declare
  expired integer;
  purged integer;
begin
  -- Rule 4: never closed, opened 7 days ago (less one job interval and a margin): close and delete now.
  with e as (
    update helpdesk.wa_takeovers
    set status = 'closed', closed_at = now(), close_reason = 'expired',
        number_hash = null, to_number = null, purged_at = now()
    where status in ('requested', 'active') and requested_at <= now() - interval '6 days 23 hours'
    returning id
  ), d as (
    delete from helpdesk.wa_takeover_messages m using e where m.takeover_id = e.id returning 1
  )
  select count(*)::int into expired from e;

  -- Rule 2: closed 23 hours ago or more: delete (always within 24 hours of closing).
  with p as (
    update helpdesk.wa_takeovers set number_hash = null, to_number = null, purged_at = now()
    where status = 'closed' and purged_at is null and closed_at <= now() - interval '23 hours'
    returning id
  ), d as (
    delete from helpdesk.wa_takeover_messages m using p where m.takeover_id = p.id returning 1
  )
  select count(*)::int into purged from p;

  return expired + purged;
end;
$$;
revoke execute on function helpdesk.wa_takeover_purge() from public, anon, authenticated, helpdesk_service;
grant execute on function helpdesk.wa_takeover_purge() to service_role;

-- The scan's "past the deadline" figure now also counts open takeovers older than 7 days.
create or replace function helpdesk.wa_takeover_stats() returns jsonb
language sql stable security invoker set search_path = helpdesk as $$
  select jsonb_build_object(
    'open', (select count(*) from helpdesk.wa_takeovers where status in ('requested', 'active')),
    'oldestOpenSeconds', coalesce((select extract(epoch from now() - min(requested_at))::int
                                   from helpdesk.wa_takeovers where status in ('requested', 'active')), 0),
    -- content held past a deadline (24 hours after closing, or 7 days after opening): must always be 0
    'overdue', (select count(*) from helpdesk.wa_takeovers
                where purged_at is null
                  and ((status = 'closed' and closed_at < now() - interval '24 hours')
                    or (status in ('requested', 'active') and requested_at < now() - interval '7 days'))));
$$;
