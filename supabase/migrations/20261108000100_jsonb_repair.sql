-- Repair jsonb values stored as JSON strings (docs/helpdesk/build-plan/phase-3-review.md, section 3a).
-- Until functions/src/edge/postgres.ts registered `postgresTypes`, postgres.js JSON-encoded jsonb
-- parameters that the handlers had already encoded, so objects and arrays were stored as JSON strings
-- (for example audit details, idempotency results, history snapshots). This converts every such value
-- in public jsonb columns back to the object or array it encodes. A string that does not hold a JSON
-- object or array is left as it is. Safe to run again: repaired values are no longer strings.

create or replace function app.jsonb_container_or_null(raw text) returns jsonb
language plpgsql immutable as $$
declare
  v jsonb;
begin
  if raw is null or raw !~ '^\s*[\[{]' then return null; end if;
  v := raw::jsonb;
  return case when jsonb_typeof(v) in ('object', 'array') then v end;
exception when others then
  return null;
end;
$$;

-- Returns how many values were repaired per column, e.g. {"audit_logs.details": 20}.
create or replace function app.repair_stringified_jsonb() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c record;
  n bigint;
  out jsonb := '{}'::jsonb;
begin
  for c in
    select table_name, column_name from information_schema.columns
    where table_schema = 'public' and data_type = 'jsonb'
    order by table_name, column_name
  loop
    execute format(
      'update public.%I set %I = app.jsonb_container_or_null(%I #>> ''{}'')
       where jsonb_typeof(%I) = ''string'' and app.jsonb_container_or_null(%I #>> ''{}'') is not null',
      c.table_name, c.column_name, c.column_name, c.column_name, c.column_name
    );
    get diagnostics n = row_count;
    if n > 0 then out := out || jsonb_build_object(c.table_name || '.' || c.column_name, n); end if;
  end loop;
  return out;
end;
$$;

revoke execute on function app.jsonb_container_or_null(text) from public, anon, authenticated;
revoke execute on function app.repair_stringified_jsonb() from public, anon, authenticated;

do $$
declare
  repaired jsonb := app.repair_stringified_jsonb();
begin
  raise notice 'jsonb values repaired: %', repaired;
end;
$$;
