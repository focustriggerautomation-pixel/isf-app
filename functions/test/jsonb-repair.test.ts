/**
 * jsonb values stored as JSON strings by the old postgres.js setup (phase 3 review, section 3a):
 * the replay bug they caused, and the repair in migration 20261108000100_jsonb_repair.sql.
 */
import { describe, expect, it } from 'vitest';
import { db } from '../src/core/db';
import { runOnce } from '../src/core/idempotency';
import { testPg } from './support/setup';

const typeOf = async (table: string, column: string, where: string) =>
  (
    await testPg().query<{ t: string }>(`select jsonb_typeof(${column}) as t from public.${table} where ${where}`)
  ).rows.map((r) => r.t);

/** Reproduce what the old driver did: store the JSON text of a value as a JSON string. */
const stringify = (table: string, column: string, where: string) =>
  testPg().query(`update public.${table} set ${column} = to_jsonb(${column}::text) where ${where}`);

describe('app.repair_stringified_jsonb', () => {
  it('a stringified idempotency result replays as garbage; after the repair it replays the object', async () => {
    const uid = '00000000-0000-4000-8000-000000000001';
    const first = await runOnce(uid, 'testOperation', 'op-replay-001', async () => ({
      requestId: 'r-1',
      status: 'open',
    }));
    expect(first).toEqual({ requestId: 'r-1', status: 'open' });

    await stringify('idempotency_keys', 'result', `operation = 'testOperation'`);
    const broken = await runOnce(uid, 'testOperation', 'op-replay-001', async () => ({
      requestId: 'never',
      status: 'x',
    }));
    expect(broken).not.toMatchObject({ requestId: 'r-1' }); // a string spread into an object

    expect(await db().query(`select app.repair_stringified_jsonb() as r`)).toEqual([
      { r: { 'idempotency_keys.result': 1 } },
    ]);
    const replay = await runOnce(uid, 'testOperation', 'op-replay-001', async () => ({
      requestId: 'never',
      status: 'x',
    }));
    expect(replay).toEqual({ requestId: 'r-1', status: 'open', replayed: true });
  });

  it('repairs objects and arrays in every public jsonb column, leaves real strings alone, and is safe to re-run', async () => {
    await testPg().exec(`
      insert into public.audit_logs (actor_uid, actor_role, action, entity_type, entity_id, result, details) values
        ('u', 'system', 'test.object', 'test', '1', 'success', '{"reason":"x","version":2}'),
        ('u', 'system', 'test.array', 'test', '2', 'success', '[1,2]'),
        ('u', 'system', 'test.scalar', 'test', '3', 'success', '"just text"'),
        ('u', 'system', 'test.number', 'test', '4', 'success', '"42"'),
        ('u', 'system', 'test.bad', 'test', '5', 'success', '"{not json"');
    `);
    await stringify('audit_logs', 'details', `action in ('test.object', 'test.array')`);
    expect(await typeOf('audit_logs', 'details', `action like 'test.%' order by entity_id`)).toEqual([
      'string',
      'string',
      'string',
      'string',
      'string',
    ]);

    const [{ r }] = (await db().query<{ r: Record<string, number> }>(`select app.repair_stringified_jsonb() as r`)) as [
      { r: Record<string, number> },
    ];
    expect(r).toEqual({ 'audit_logs.details': 2 });
    expect(await typeOf('audit_logs', 'details', `action like 'test.%' order by entity_id`)).toEqual([
      'object',
      'array',
      'string',
      'string',
      'string',
    ]);
    const obj = await db().query<{ details: unknown }>(
      `select details from public.audit_logs where action = 'test.object'`,
    );
    expect(obj[0]!.details).toEqual({ reason: 'x', version: 2 });

    expect(await db().query(`select app.repair_stringified_jsonb() as r`)).toEqual([{ r: {} }]);
  });

  it('is not callable by clients', async () => {
    for (const role of ['anon', 'authenticated']) {
      await expect(
        testPg().transaction(async (tx) => {
          await tx.query(`select set_config('role', $1, true)`, [role]);
          await tx.query(`select app.repair_stringified_jsonb()`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
  });
});
