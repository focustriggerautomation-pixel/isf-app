/**
 * WhatsApp staff takeover (AI Help Desk HR-H-04) against the real migrations: access control,
 * encryption at rest, the reply window, closure, and deletion within 24 hours of closing (HQ-29).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { decrypt, encrypt, importKey } from '../src/helpdesk/adapters/whatsapp/secure';
import { decryptText, encryptText, setWhatsAppKey } from '../src/core/whatsappCrypto';
import {
  claimWhatsAppTakeover,
  closeWhatsAppTakeover,
  getWhatsAppTakeover,
  listWhatsAppTakeovers,
  replyWhatsAppTakeover,
  TAKEOVER_CLOSED_TEXT,
} from '../src/whatsapp/takeover';
import { testPg } from './support/setup';
import { auditEntries, call, createUser, expectError, opId, uid, type TestUser } from './helpers';

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
const NUMBER = '919000012345';
const HASH = 'number-hash-1';
const EVENT = 'startup-jathara-2026';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const desk: TestUser = { uid: uid('desk-1'), role: 'desk' };
const desk2: TestUser = { uid: uid('desk-2'), role: 'desk' };
const regLead: TestUser = { uid: uid('lead-1'), role: 'lead', scope: { leadTeamIds: ['registration'] } };
const otherLead: TestUser = { uid: uid('lead-2'), role: 'lead', scope: { leadTeamIds: ['hospitality'] } };
const volunteer: TestUser = { uid: uid('volunteer-1'), role: 'volunteer' };
const faculty: TestUser = { uid: uid('faculty-1'), role: 'faculty' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };

let hdKey: CryptoKey;

/** As the Help Desk's own database role, exactly as the WhatsApp worker calls it. */
const asHelpdesk = <T>(text: string, params: unknown[] = []) =>
  testPg().transaction(async (tx) => {
    await tx.query(`select set_config('role', 'helpdesk_service', true)`);
    return (await tx.query<T>(text, params)).rows;
  });
const q = async <T>(text: string, params: unknown[] = []) => (await testPg().query<T>(text, params)).rows;

/** A person asks for staff and writes once (Help Desk side, Help Desk encryption). */
async function openTakeover(hash = HASH): Promise<string> {
  const [r] = await asHelpdesk<{ r: { id: string; created: boolean } }>(
    `select helpdesk.wa_takeover_request($1, $2, $3) as r`,
    [EVENT, hash, await encrypt(hdKey, NUMBER)],
  );
  await asHelpdesk(`select helpdesk.wa_takeover_add_in($1::uuid, $2)`, [
    r!.r.id,
    await encrypt(hdKey, 'My bag is lost near hall B'),
  ]);
  return r!.r.id;
}

beforeAll(async () => {
  hdKey = await importKey(KEY);
  await setWhatsAppKey(KEY);
});
afterAll(() => setWhatsAppKey(null));
beforeEach(async () => {
  await testPg().exec(`truncate helpdesk.wa_takeovers, helpdesk.wa_outbound restart identity cascade`);
  for (const u of [admin, desk, desk2, regLead, otherLead, volunteer, faculty, visitor]) await createUser(u);
});

describe('access control', () => {
  it('only the Registration & Helpdesk desk, its leads and Super Admin see the queue', async () => {
    const id = await openTakeover();
    for (const u of [desk, regLead, admin]) {
      const { takeovers } = await call(listWhatsAppTakeovers, u, {});
      expect(takeovers.map((t) => t.id)).toEqual([id]);
    }
    for (const u of [visitor, volunteer, faculty, otherLead]) {
      await expectError(call(listWhatsAppTakeovers, u, {}), 'permission-denied');
    }
    await expectError(call(listWhatsAppTakeovers, null, {}), 'unauthenticated');
  });

  it('the queue holds no message content and no phone number', async () => {
    await openTakeover();
    const text = JSON.stringify(await call(listWhatsAppTakeovers, desk, {}));
    expect(text).not.toContain('bag');
    expect(text).not.toContain(NUMBER);
    expect(text).not.toContain(HASH);
  });

  it('HT-S14: content is readable only by the staff member holding it, and by Super Admin; denials are audited', async () => {
    const id = await openTakeover();
    await expectError(call(getWhatsAppTakeover, desk, { id }), 'permission-denied');
    await call(claimWhatsAppTakeover, desk, { id });
    const detail = await call(getWhatsAppTakeover, desk, { id });
    expect(detail.messages.map((m) => m.text)).toEqual(['My bag is lost near hall B']);
    await expectError(call(getWhatsAppTakeover, desk2, { id }), 'permission-denied');
    await expectError(call(getWhatsAppTakeover, regLead, { id }), 'permission-denied');
    expect((await call(getWhatsAppTakeover, admin, { id })).messages).toHaveLength(1);
    const denied = (await auditEntries('whatsapp_takeover.view', id)).filter((a) => a.result === 'denied');
    expect(denied.map((a) => a.actorUid).sort()).toEqual([desk.uid, desk2.uid, regLead.uid].sort());
  });

  it('a second staff member cannot take or reply to a held conversation; Super Admin can reassign', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await expectError(call(claimWhatsAppTakeover, desk2, { id }), 'failed-precondition');
    await expectError(
      call(replyWhatsAppTakeover, desk2, { id, text: 'Hello', operationId: opId('r') }),
      'permission-denied',
    );
    await call(claimWhatsAppTakeover, admin, { id });
    await expectError(
      call(replyWhatsAppTakeover, desk, { id, text: 'Hello', operationId: opId('r') }),
      'permission-denied',
    );
  });

  it('clients and the Help Desk role cannot read conversation content from the database', async () => {
    await openTakeover();
    await expect(asHelpdesk(`select body from helpdesk.wa_takeover_messages`)).rejects.toThrow(/permission denied/);
    for (const role of ['anon', 'authenticated']) {
      await expect(
        testPg().transaction(async (tx) => {
          await tx.query(`select set_config('role', $1, true)`, [role]);
          await tx.query(`select * from helpdesk.wa_takeovers`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('refuses to run without the WhatsApp key', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await setWhatsAppKey(null);
    try {
      await expectError(call(getWhatsAppTakeover, desk, { id }), 'failed-precondition');
    } finally {
      await setWhatsAppKey(KEY);
    }
  });
});

describe('encrypted storage and replies', () => {
  it('stores messages and queued replies encrypted; the Help Desk can read what the backend wrote', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await call(replyWhatsAppTakeover, desk, { id, text: 'We have your bag at the help desk.', operationId: opId('r') });

    const stored = await q<{ direction: string; body: string }>(
      `select direction, body from helpdesk.wa_takeover_messages order by id`,
    );
    expect(stored.map((m) => m.direction)).toEqual(['in', 'out']);
    for (const m of stored) expect(m.body).not.toMatch(/bag/);
    expect(await decrypt(hdKey, stored[1]!.body)).toBe('We have your bag at the help desk.');
    expect(await decryptText((await importKey(KEY)) as CryptoKey, stored[0]!.body)).toBe('My bag is lost near hall B');

    const [out] = await q<{ to_number: string; body_ref: string }>(
      `select to_number, body_ref from helpdesk.wa_outbound`,
    );
    expect(out!.to_number).not.toContain(NUMBER);
    expect(await decrypt(hdKey, out!.to_number)).toBe(NUMBER);
    expect(JSON.parse(await decrypt(hdKey, out!.body_ref))).toMatchObject({
      type: 'text',
      text: { body: 'We have your bag at the help desk.' },
    });
  });

  it('a retried reply with the same operation ID is sent once', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    const operationId = opId('same');
    await call(replyWhatsAppTakeover, desk, { id, text: 'Once', operationId });
    await call(replyWhatsAppTakeover, desk, { id, text: 'Once', operationId });
    expect(await q(`select id from helpdesk.wa_outbound`)).toHaveLength(1);
  });

  it('no free-form reply more than 24 hours after the person last wrote (Meta window)', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await q(`update helpdesk.wa_takeovers set last_user_at = now() - interval '25 hours'`);
    await expectError(
      call(replyWhatsAppTakeover, desk, { id, text: 'Late', operationId: opId('late') }),
      'failed-precondition',
    );
  });

  it('audit rows say who did what, never what was written', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await call(getWhatsAppTakeover, desk, { id });
    await call(replyWhatsAppTakeover, desk, { id, text: 'Secret-ish reply text', operationId: opId('r') });
    await call(closeWhatsAppTakeover, desk, { id, reason: 'resolved', operationId: opId('c') });
    const all = [
      ...(await auditEntries('whatsapp_takeover.claim', id)),
      ...(await auditEntries('whatsapp_takeover.view', id)),
      ...(await auditEntries('whatsapp_takeover.reply', id)),
      ...(await auditEntries('whatsapp_takeover.close', id)),
    ];
    expect(all.map((a) => a.action)).toEqual([
      'whatsapp_takeover.claim',
      'whatsapp_takeover.view',
      'whatsapp_takeover.reply',
      'whatsapp_takeover.close',
    ]);
    const text = JSON.stringify(all);
    expect(text).not.toMatch(/Secret-ish|bag|9000012345/);
  });

  it('one open takeover per number', async () => {
    const a = await openTakeover();
    const [again] = await asHelpdesk<{ r: { id: string; created: boolean } }>(
      `select helpdesk.wa_takeover_request($1, $2, $3) as r`,
      [EVENT, HASH, await encrypt(hdKey, NUMBER)],
    );
    expect(again!.r).toMatchObject({ id: a, created: false });
  });
});

describe('closure', () => {
  it('closing hands the person back to the bot, tells them, and drops the number at once', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    const r = await call(closeWhatsAppTakeover, desk, { id, reason: 'resolved', operationId: opId('c') });
    expect(r).toMatchObject({ status: 'closed', notified: true });
    const [t] = await q<{ status: string; to_number: string | null; closed_by: string; close_reason: string }>(
      `select status, to_number, closed_by, close_reason from helpdesk.wa_takeovers`,
    );
    expect(t).toEqual({ status: 'closed', to_number: null, closed_by: desk.uid, close_reason: 'resolved' });
    const [out] = await q<{ body_ref: string }>(`select body_ref from helpdesk.wa_outbound`);
    expect(JSON.parse(await decrypt(hdKey, out!.body_ref)).text.body).toBe(TAKEOVER_CLOSED_TEXT);
    // The Help Desk sees no open takeover and stores nothing more.
    const [open] = await asHelpdesk<{ r: unknown }>(`select helpdesk.wa_takeover_open($1) as r`, [HASH]);
    expect(open!.r).toBeNull();
    const [added] = await asHelpdesk<{ r: boolean }>(`select helpdesk.wa_takeover_add_in($1::uuid, 'x') as r`, [id]);
    expect(added!.r).toBe(false);
  });

  it('only the holder or Super Admin can close; closed conversations cannot be taken or answered', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await expectError(
      call(closeWhatsAppTakeover, desk2, { id, reason: 'resolved', operationId: opId('c') }),
      'permission-denied',
    );
    await call(closeWhatsAppTakeover, admin, { id, reason: 'not_needed', operationId: opId('c') });
    await expectError(call(claimWhatsAppTakeover, desk, { id }), 'failed-precondition');
    await expectError(
      call(replyWhatsAppTakeover, desk, { id, text: 'Hi', operationId: opId('r') }),
      'permission-denied',
    );
  });

  it('a new request after closing opens a new takeover', async () => {
    const first = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id: first });
    await call(closeWhatsAppTakeover, desk, { id: first, reason: 'resolved', operationId: opId('c') });
    const second = await openTakeover();
    expect(second).not.toBe(first);
  });
});

describe('expiry: content deleted within 24 hours after closing (HQ-29)', () => {
  const purge = async () => (await q<{ n: number }>(`select helpdesk.wa_takeover_purge() as n`))[0]!.n;
  const stats = async () =>
    (await asHelpdesk<{ r: { open: number; overdue: number } }>(`select helpdesk.wa_takeover_stats() as r`))[0]!.r;

  it('keeps content while open or recently closed, deletes it 23 hours after closing, keeps redacted metadata', async () => {
    const id = await openTakeover();
    expect(await purge()).toBe(0); // open: never deleted by the job
    await call(claimWhatsAppTakeover, desk, { id });
    await call(replyWhatsAppTakeover, desk, { id, text: 'Reply', operationId: opId('r') });
    await call(closeWhatsAppTakeover, desk, { id, reason: 'resolved', operationId: opId('c') });

    await q(`update helpdesk.wa_takeovers set closed_at = now() - interval '22 hours 59 minutes'`);
    expect(await purge()).toBe(0);
    expect(await q(`select id from helpdesk.wa_takeover_messages`)).toHaveLength(2);

    await q(`update helpdesk.wa_takeovers set closed_at = now() - interval '23 hours 1 minute'`);
    expect(await purge()).toBe(1);
    expect(await q(`select id from helpdesk.wa_takeover_messages`)).toHaveLength(0);
    const [kept] = await q<Record<string, unknown>>(
      `select number_hash, to_number, status, message_count, assigned_to, closed_by, close_reason, purged_at is not null as purged
       from helpdesk.wa_takeovers`,
    );
    expect(kept).toEqual({
      number_hash: null,
      to_number: null,
      status: 'closed',
      message_count: 2,
      assigned_to: desk.uid,
      closed_by: desk.uid,
      close_reason: 'resolved',
      purged: true,
    });
    expect(await purge()).toBe(0); // idempotent
  });

  it('the scan figure flags content held past 24 hours, and the job clears it', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await call(closeWhatsAppTakeover, desk, { id, reason: 'resolved', operationId: opId('c') });
    expect(await stats()).toMatchObject({ open: 0, overdue: 0 });
    await q(`update helpdesk.wa_takeovers set closed_at = now() - interval '25 hours'`);
    expect(await stats()).toMatchObject({ overdue: 1 });
    await purge();
    expect(await stats()).toMatchObject({ overdue: 0 });
  });

  it('the job is not callable by clients or the Help Desk role', async () => {
    await expect(asHelpdesk(`select helpdesk.wa_takeover_purge()`)).rejects.toThrow(/permission denied/);
  });

  it('backend and Help Desk encryption are the same format', async () => {
    const key = await importKey(KEY);
    expect(await decrypt(key, await encryptText(key, 'from backend'))).toBe('from backend');
    expect(await decryptText(key, await encrypt(key, 'from help desk'))).toBe('from help desk');
  });
});

describe('expiry: never-closed handovers hard-deleted 7 days after opening (HQ-29 rule 4)', () => {
  const purge = async () => (await q<{ n: number }>(`select helpdesk.wa_takeover_purge() as n`))[0]!.n;
  const opened = (ago: string) => q(`update helpdesk.wa_takeovers set requested_at = now() - $1::interval`, [ago]);
  const state = async () =>
    (
      await q<Record<string, unknown>>(
        `select status, close_reason, closed_by, number_hash, to_number, purged_at is not null as purged, message_count,
           (select count(*)::int from helpdesk.wa_takeover_messages) as messages
         from helpdesk.wa_takeovers`,
      )
    )[0]!;

  it('keeps a waiting handover until 6 days 23 hours, then closes it as expired and deletes its content', async () => {
    await openTakeover();
    await opened('6 days 22 hours 59 minutes');
    expect(await purge()).toBe(0);
    expect(await state()).toMatchObject({ status: 'requested', messages: 1, purged: false });

    await opened('6 days 23 hours 1 minute');
    expect(await purge()).toBe(1);
    expect(await state()).toEqual({
      status: 'closed',
      close_reason: 'expired',
      closed_by: null,
      number_hash: null,
      to_number: null,
      purged: true,
      message_count: 1,
      messages: 0,
    });
    expect(await purge()).toBe(0);
  });

  it('also applies while a staff member holds it; the bot then answers again and staff can no longer act', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await call(replyWhatsAppTakeover, desk, { id, text: 'Looking into it', operationId: opId('r') });
    await opened('7 days');
    expect(await purge()).toBe(1);
    expect(await state()).toMatchObject({ status: 'closed', close_reason: 'expired', messages: 0, purged: true });

    const [open] = await asHelpdesk<{ r: unknown }>(`select helpdesk.wa_takeover_open($1) as r`, [HASH]);
    expect(open!.r).toBeNull();
    const [added] = await asHelpdesk<{ r: boolean }>(`select helpdesk.wa_takeover_add_in($1::uuid, 'x') as r`, [id]);
    expect(added!.r).toBe(false);
    expect((await call(getWhatsAppTakeover, desk, { id })).messages).toEqual([]);
    await expectError(
      call(replyWhatsAppTakeover, desk, { id, text: 'Hello?', operationId: opId('r') }),
      'permission-denied',
    );
    await expectError(call(claimWhatsAppTakeover, desk, { id }), 'failed-precondition');
    expect(await call(closeWhatsAppTakeover, desk, { id, reason: 'resolved', operationId: opId('c') })).toMatchObject({
      status: 'closed',
      notified: false,
    });
  });

  it('the person can ask again after expiry and gets a new takeover', async () => {
    const first = await openTakeover();
    await opened('7 days');
    await purge();
    expect(await openTakeover()).not.toBe(first);
  });

  it('the scan figure counts an open handover past 7 days, and the job clears it', async () => {
    await openTakeover();
    await opened('6 days 23 hours 30 minutes');
    expect(
      (await asHelpdesk<{ r: { overdue: number } }>(`select helpdesk.wa_takeover_stats() as r`))[0]!.r.overdue,
    ).toBe(0);
    await opened('7 days 1 minute');
    expect(
      (await asHelpdesk<{ r: { overdue: number } }>(`select helpdesk.wa_takeover_stats() as r`))[0]!.r.overdue,
    ).toBe(1);
    await purge();
    expect(
      (await asHelpdesk<{ r: { overdue: number } }>(`select helpdesk.wa_takeover_stats() as r`))[0]!.r.overdue,
    ).toBe(0);
  });

  it('staff cannot choose "expired" as a close reason', async () => {
    const id = await openTakeover();
    await call(claimWhatsAppTakeover, desk, { id });
    await expectError(
      call(closeWhatsAppTakeover, desk, { id, reason: 'expired', operationId: opId('c') }),
      'invalid-argument',
    );
  });
});
