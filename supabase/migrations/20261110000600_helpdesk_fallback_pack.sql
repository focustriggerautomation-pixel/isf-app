-- HT-O04 (HDP-22, phase 6): public answers while the database is unreachable. The pack builder
-- also signs a public-only copy of every pack (public items only, lookups and help requests off;
-- signed with scope `public`, so it can never be activated as a full pack). The static fallback
-- build (scripts/build-static-fallback.mjs) publishes the copy of the ACTIVE pack next to the
-- fallback page; a Help Desk worker with no pack in memory and no database loads it from there
-- (HELPDESK_FALLBACK_PACK_URL) and verifies it as it verifies every pack (P1, P3, P4).
alter table helpdesk.pack_files add column public_body text;

-- Public information only, for the event anyone sees (the current one; Super Admin's working one).
-- Only the active version: a release that has not passed P6 is never published.
create function public.helpdesk_fallback_pack() returns text
language sql stable security definer set search_path = '' as $$
  select f.public_body
  from helpdesk.active_packs a
  join helpdesk.pack_files f on f.event_id = a.event_id and f.pack_version = a.pack_version
  where a.event_id = (select app.content_event_id())
$$;
revoke execute on function public.helpdesk_fallback_pack() from public;
grant execute on function public.helpdesk_fallback_pack() to anon, authenticated;
