-- R-15 (HDP-29), HD-20, HDP-11 section 5: the static fallback content, built by the pack builder
-- with every release: event name, safety route, support contacts and the top public answers with
-- "as of" times. Public information only. Three copies read it: the app (cached), the static page
-- on GitHub Pages (refreshed every 15 minutes by a GitHub Action) and print.
create table public.helpdesk_fallback (
  event_id text primary key references public.events (id) on delete cascade,
  pack_version integer not null,
  body jsonb not null check (jsonb_typeof(body) = 'object' and pg_column_size(body) < 200000),
  built_at timestamptz not null default now()
);
alter table public.helpdesk_fallback enable row level security;
-- Anyone may read the fallback of the event they see (the current one; Super Admin's working one).
create policy helpdesk_fallback_read on public.helpdesk_fallback for select to anon, authenticated
  using (event_id = (select app.content_event_id()));
revoke insert, update, delete on public.helpdesk_fallback from anon, authenticated;
