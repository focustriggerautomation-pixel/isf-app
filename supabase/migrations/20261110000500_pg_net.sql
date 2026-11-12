-- pg_net, used by helpdesk.call_ops() (pack activation, WhatsApp sender and sweeper; HDP-06 section 3,
-- HDP-09 section 4.2). Earlier migrations assumed it was switched on in the project; a fresh stack
-- (CI, a new project) did not have it, so `supabase db lint` reported schema "net" missing.
-- pg_net is available on every Supabase project. Elsewhere (PGlite in the unit tests) this is a no-op,
-- and call_ops() already does nothing when pg_net or its Vault secrets are missing.
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net is not available here; Help Desk activation and WhatsApp sending must be triggered another way.';
end;
$$;
