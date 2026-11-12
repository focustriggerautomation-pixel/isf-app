-- R-07 after merging main's new design: the edition name and motto shown in the app's hero are
-- per-event facts, so they live in public.events (and are copied to event_info like the others)
-- instead of a hard-coded constant. Startup Jathara's values are the ones main's design used.
alter table public.events
  add column edition text check (char_length(edition) <= 80),
  add column tagline text check (char_length(tagline) <= 80);
alter table public.event_info
  add column edition text,
  add column tagline text;

create or replace function app.sync_event_info() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.event_info (id, name, organiser, host, start_date, end_date, welcome_dinner_date, timezone,
                                 pre_event_label, edition, tagline)
  values (new.id, new.name, new.organiser, new.host, new.start_date::text, new.end_date::text,
          new.schedule_from::text, new.timezone, new.pre_event_label, new.edition, new.tagline)
  on conflict (id) do update set
    name = excluded.name, organiser = excluded.organiser, host = excluded.host,
    start_date = excluded.start_date, end_date = excluded.end_date,
    welcome_dinner_date = excluded.welcome_dinner_date, timezone = excluded.timezone,
    pre_event_label = excluded.pre_event_label, edition = excluded.edition, tagline = excluded.tagline,
    updated_at = now();
  return new;
end;
$$;

update public.events
set edition = 'Startup Jathara @ Dandakaranya', tagline = 'The Future Grows from the Roots'
where id = 'startup-jathara-2026';
