-- Scheduled scans (§11.2, §11.3, §11.4), run by pg_cron on Supabase.
-- Each item is notified once; the outbox trigger delivers it to the inbox.

-- Overdue tasks: notify the coordinator and the team's leads; high/urgent
-- delays are significant for management too (§11.4).
create or replace function app.scan_overdue_tasks(at_time timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  t record;
  admins uuid[];
  recipients uuid[];
  notified integer := 0;
begin
  select coalesce(array_agg(p.id), '{}') into admins
  from public.profiles p where p.role = 'super_admin' and p.account_status = 'active';

  for t in
    select tk.id, tk.priority, tk.responsible_faculty_id, coalesce(tm.lead_user_ids, '{}') as leads
    from public.tasks tk
    left join public.teams tm on tm.id = tk.team_id
    where tk.status in ('assigned', 'accepted', 'in_progress', 'blocked')
      and tk.due_at < at_time
      and tk.overdue_notified_at is null
    order by tk.due_at
    limit 200
    for update of tk skip locked
  loop
    recipients := array_remove(
      array[t.responsible_faculty_id] || t.leads
        || case when t.priority in ('high', 'urgent') then admins else '{}'::uuid[] end,
      null
    );
    update public.tasks set overdue_notified_at = now() where id = t.id;
    insert into public.notification_outbox (recipient_uids, type, title, body, entity_type, entity_id)
    values (
      array(select distinct unnest(recipients)),
      'task_overdue', 'Overdue task', 'A task in your scope is overdue.', 'task', t.id::text
    );
    notified := notified + 1;
  end loop;
  return notified;
end;
$$;

-- Remind assignees about shifts starting within the next hour.
create or replace function app.remind_upcoming_shifts(at_time timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s record;
  reminded integer := 0;
begin
  for s in
    select sh.id, sh.assignee_ids
    from public.shifts sh
    where sh.status = 'scheduled'
      and sh.reminder_sent_at is null
      and sh.start_at >= at_time
      and sh.start_at <= at_time + interval '1 hour'
    for update skip locked
  loop
    update public.shifts set reminder_sent_at = now() where id = s.id;
    insert into public.notification_outbox (recipient_uids, type, title, body, entity_type, entity_id)
    values (s.assignee_ids, 'shift_reminder', 'Shift reminder', 'Your shift starts soon.', 'shift', s.id::text);
    reminded := reminded + 1;
  end loop;
  return reminded;
end;
$$;

-- Idempotency records only need to outlive client retries (7 days).
create or replace function app.purge_expired_idempotency_keys() returns integer
language sql security definer set search_path = public as $$
  with gone as (delete from public.idempotency_keys where expires_at < now() returning 1)
  select count(*)::integer from gone
$$;

revoke execute on function app.scan_overdue_tasks(timestamptz) from public, anon, authenticated;
revoke execute on function app.remind_upcoming_shifts(timestamptz) from public, anon, authenticated;
revoke execute on function app.purge_expired_idempotency_keys() from public, anon, authenticated;

-- Schedules (Asia/Kolkata does not matter here: the scans compare instants).
-- pg_cron is available on every Supabase project, including the free plan.
do $$
begin
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron is not available here; schedule the scans another way.';
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$ select cron.schedule('overdue-task-scan', '*/30 * * * *', 'select app.scan_overdue_tasks()') $cron$;
    execute $cron$ select cron.schedule('shift-reminders', '*/15 * * * *', 'select app.remind_upcoming_shifts()') $cron$;
    execute $cron$ select cron.schedule('purge-idempotency-keys', '17 3 * * *', 'select app.purge_expired_idempotency_keys()') $cron$;
  end if;
end;
$$;
