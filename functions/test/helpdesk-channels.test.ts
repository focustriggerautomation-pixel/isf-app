/**
 * Phase 4 database pieces against the real migrations (PGlite): shared rate buckets, the WhatsApp
 * store-first queue, OTP sessions and the outbound queue, run as the Help Desk's own role.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { testPg } from './support/setup';

const asHelpdesk = <T>(text: string, params: unknown[] = []) =>
  testPg().transaction(async (tx) => {
    await tx.query(`select set_config('role', 'helpdesk_service', true)`);
    return (await tx.query<T>(text, params)).rows;
  });
const one = async <T>(text: string, params: unknown[] = []) => (await asHelpdesk<{ r: T }>(text, params))[0]!.r;

beforeEach(async () => {
  await testPg().exec(
    `truncate helpdesk.rate_buckets, helpdesk.wa_inbound, helpdesk.wa_sessions, helpdesk.wa_outbound restart identity`,
  );
});

describe('helpdesk.rate_hit', () => {
  it('allows up to the limit per key and window, keys apart', async () => {
    const hits = [];
    for (let i = 0; i < 4; i++) hits.push(await one<boolean>(`select helpdesk.rate_hit('k1', 600, 3) as r`));
    expect(hits).toEqual([true, true, true, false]);
    expect(await one<boolean>(`select helpdesk.rate_hit('k2', 600, 3) as r`)).toBe(true);
  });
});

describe('WhatsApp inbound queue', () => {
  it('stores once, claims once, and clears the encrypted payload when finished', async () => {
    const store = () => one<boolean>(`select helpdesk.wa_store_inbound('m1', 'hash', 'cipher', 'trace') as r`);
    expect(await store()).toBe(true);
    expect(await store()).toBe(false); // Meta re-delivery
    const claim = () => one<boolean>(`select helpdesk.wa_claim_inbound('m1') as r`);
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
    await asHelpdesk(`select helpdesk.wa_finish_inbound('m1', 'answered')`);
    const [row] = (
      await testPg().query<{ status: string; payload: string | null; attempts: number }>(
        `select status, payload, attempts from helpdesk.wa_inbound`,
      )
    ).rows;
    expect(row).toEqual({ status: 'answered', payload: null, attempts: 1 });
  });

  it('the sweeper takes only messages left waiting longer than the limit', async () => {
    await asHelpdesk(
      `select helpdesk.wa_store_inbound('old', 'h', 'c1', 't1'), helpdesk.wa_store_inbound('new', 'h', 'c2', 't2')`,
    );
    await testPg().query(
      `update helpdesk.wa_inbound set updated_at = now() - interval '5 minutes' where meta_message_id = 'old'`,
    );
    const stale = await one<{ metaMessageId: string; payload: string; attempts: number }[]>(
      `select helpdesk.wa_claim_stale(60, 50) as r`,
    );
    expect(stale).toEqual([{ metaMessageId: 'old', numberHash: 'h', payload: 'c1', traceId: 't1', attempts: 1 }]);
  });
});

describe('WhatsApp sessions', () => {
  it('round-trips the OTP session with camelCase keys', async () => {
    const s = {
      numberHash: 'h1',
      verifiedUntil: null,
      otpHash: 'code-hash',
      otpExpiresAt: '2026-12-18T10:05:00.000Z',
      otpAttempts: 2,
      sendsWindowStart: '2026-12-18T10:00:00.000Z',
      sendsInWindow: 1,
      sendsDay: '2026-12-18',
      sendsToday: 1,
      lockoutUntil: null,
    };
    await asHelpdesk(`select helpdesk.wa_put_session($1::jsonb)`, [JSON.stringify(s)]);
    await asHelpdesk(`select helpdesk.wa_put_session($1::jsonb)`, [JSON.stringify({ ...s, otpAttempts: 3 })]);
    const got = await one<Record<string, unknown>>(`select helpdesk.wa_get_session('h1') as r`);
    expect(got).toMatchObject({ numberHash: 'h1', otpHash: 'code-hash', otpAttempts: 3, sendsDay: '2026-12-18' });
    expect(Date.parse(got.otpExpiresAt as string)).toBe(Date.parse(s.otpExpiresAt));
    expect(await one(`select helpdesk.wa_get_session('nobody') as r`)).toBeNull();
  });
});

describe('WhatsApp outbound queue', () => {
  it('claims, backs off on retry, and clears the number once sent or failed', async () => {
    const id = await one<string>(`select helpdesk.wa_enqueue('enc-number', '{"type":"text"}') as r`);
    const claim = () =>
      one<{ id: number; toNumber: string; attempts: number }[]>(`select helpdesk.wa_claim_outbound(10) as r`);
    expect(await claim()).toEqual([{ id: Number(id), toNumber: 'enc-number', body: '{"type":"text"}', attempts: 1 }]);
    expect(await claim()).toEqual([]); // being sent
    await asHelpdesk(`select helpdesk.wa_mark_outbound($1, 'queued')`, [id]);
    expect(await claim()).toEqual([]); // backing off
    await testPg().query(`update helpdesk.wa_outbound set next_attempt_at = now() - interval '1 second'`);
    expect((await claim())[0]!.attempts).toBe(2);
    await asHelpdesk(`select helpdesk.wa_mark_outbound($1, 'sent')`, [id]);
    const [row] = (
      await testPg().query<{ status: string; to_number: string | null; sent_at: Date | null }>(
        `select status, to_number, sent_at from helpdesk.wa_outbound`,
      )
    ).rows;
    expect(row!.status).toBe('sent');
    expect(row!.to_number).toBeNull();
    expect(row!.sent_at).not.toBeNull();
    expect(await one(`select helpdesk.wa_queue_stats() as r`)).toEqual({
      inbound: 0,
      oldestInboundSeconds: 0,
      outbound: 0,
      oldestOutboundSeconds: 0,
    });
  });
});

describe('channel functions are closed to clients', () => {
  it('anon and authenticated cannot call them or read the tables', async () => {
    for (const role of ['anon', 'authenticated']) {
      await expect(
        testPg().transaction(async (tx) => {
          await tx.query(`select set_config('role', $1, true)`, [role]);
          await tx.query(`select helpdesk.rate_hit('x', 60, 1)`);
        }),
      ).rejects.toThrow(/permission denied/);
      await expect(
        testPg().transaction(async (tx) => {
          await tx.query(`select set_config('role', $1, true)`, [role]);
          await tx.query(`select * from helpdesk.wa_sessions`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('call_ops is a no-op without the Vault secrets, and the Help Desk role cannot call it', async () => {
    await testPg().query(`select helpdesk.call_ops('send')`);
    await expect(asHelpdesk(`select helpdesk.call_ops('send')`)).rejects.toThrow(/permission denied/);
  });
});
