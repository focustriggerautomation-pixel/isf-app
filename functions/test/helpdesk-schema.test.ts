/**
 * Help Desk schema isolation (R-06, HDP-19 section 3): `helpdesk_service` uses helpdesk.*
 * and reads the pack bucket, and can reach no business table. Clients reach nothing.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { testPg } from './support/setup';

/** Run one statement as a database role inside its own transaction. */
const asRole = <T>(role: string, text: string, params: unknown[] = []) =>
  testPg().transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true)`, [role]);
    return (await tx.query<T>(text, params)).rows;
  });

const DENIED = /permission denied|row-level security/;

beforeEach(async () => {
  await testPg().exec(`
    truncate helpdesk.failures, helpdesk.rate_buckets, helpdesk.conversations, helpdesk.wa_inbound,
      helpdesk.scan_runs, helpdesk.stage_counters restart identity;
    delete from storage.objects;
  `);
});

describe('helpdesk_service', () => {
  it('reads and writes helpdesk tables', async () => {
    await asRole(
      'helpdesk_service',
      `insert into helpdesk.failures (trace_id, stage, code) values ('t1', 'S6', 'E_X')`,
    );
    const rows = await asRole<{ trace_id: string }>('helpdesk_service', `select trace_id from helpdesk.failures`);
    expect(rows).toEqual([{ trace_id: 't1' }]);
  });

  it.each(['registrations', 'profiles', 'faqs', 'assistance_requests', 'notification_outbox'])(
    'cannot read public.%s',
    async (table) => {
      await expect(asRole('helpdesk_service', `select 1 from public.${table} limit 1`)).rejects.toThrow(DENIED);
    },
  );

  it('HT-S15: cannot write public tables', async () => {
    await expect(asRole('helpdesk_service', `delete from public.faqs`)).rejects.toThrow(DENIED);
  });

  it('reads the pack bucket only', async () => {
    await testPg().exec(`
      insert into storage.buckets (id, name) values ('evidence', 'evidence') on conflict do nothing;
      insert into storage.objects (bucket_id, name) values
        ('helpdesk-packs', 'evt/v1.json'), ('evidence', 'taskEvidence/x.jpg');
    `);
    const rows = await asRole<{ name: string }>('helpdesk_service', `select name from storage.objects`);
    expect(rows).toEqual([{ name: 'evt/v1.json' }]);
  });
});

describe('clients', () => {
  it.each(['anon', 'authenticated'])('%s cannot touch helpdesk tables', async (role) => {
    await expect(asRole(role, `select * from helpdesk.failures`)).rejects.toThrow(DENIED);
    await expect(
      asRole(role, `insert into helpdesk.failures (trace_id, stage, code) values ('t', 'S1', 'x')`),
    ).rejects.toThrow(DENIED);
  });
});

describe('function execute rights (HDP-08 section 5: helpdesk_service executes nothing in public)', () => {
  it('HT-S15: helpdesk_service can run no function in public, app or extensions', async () => {
    const reachable = await testPg().query<{ fn: string }>(
      `select format('%I.%I', n.nspname, p.proname) as fn
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'app', 'extensions')
         and has_schema_privilege('helpdesk_service', n.oid, 'usage')
         and has_function_privilege('helpdesk_service', p.oid, 'execute')`,
    );
    // A new function in public that PostgreSQL makes executable by everyone must be locked down
    // (revoke execute from public) or this test fails.
    expect(reachable.rows).toEqual([]);
  });

  it('HT-S15: cannot use the app schema at all', async () => {
    await expect(asRole('helpdesk_service', `select app.active_role()`)).rejects.toThrow(DENIED);
  });

  it('new helpdesk functions are not executable by clients unless granted', async () => {
    await testPg().exec(`create function helpdesk.zz_probe() returns int language sql as 'select 1'`);
    try {
      await expect(asRole('anon', `select helpdesk.zz_probe()`)).rejects.toThrow(DENIED);
      await expect(asRole('authenticated', `select helpdesk.zz_probe()`)).rejects.toThrow(DENIED);
    } finally {
      await testPg().exec(`drop function helpdesk.zz_probe()`);
    }
  });
});

describe('retention', () => {
  it('the only deletion function is the approved takeover purge (HQ-29); everything else waits for HQ-11', async () => {
    const fns = await testPg().query<{ proname: string }>(`select p.proname from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'helpdesk' and (p.proname ilike '%purge%' or p.proname ilike '%retention%' or p.proname ilike '%delete%')`);
    expect(fns.rows.map((r) => r.proname)).toEqual(['wa_takeover_purge']);
  });
});
