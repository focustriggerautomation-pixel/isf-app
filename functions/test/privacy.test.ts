/** R-10: consent records and data requests (HDP-18 sections 4 and 5). Nothing here deletes data. */
import { beforeEach, describe, expect, it } from 'vitest';
import { createDataRequest, setMyConsent, updateDataRequest } from '../src/privacy';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { auditEntries, call, createUser, expectError, opId, rows, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const other: TestUser = { uid: uid('visitor-2'), role: 'visitor' };

const seen = (u: TestUser, table: string) =>
  asClient(testPg(), u.uid, (sql) => sql.query<{ user_id: string }>(`select user_id from public.${table}`));

beforeEach(async () => {
  for (const u of [admin, visitor, other]) await createUser(u);
});

describe('consents', () => {
  it('records every change with time, source and notice version; users see only their own', async () => {
    await call(setMyConsent, visitor, { purpose: 'whatsapp_updates', granted: true });
    await call(setMyConsent, visitor, { purpose: 'whatsapp_updates', granted: false });
    const all = await rows<{ granted: boolean; source: string; noticeVersion: string }>(
      'consents',
      { userId: visitor.uid },
      'id',
    );
    expect(all.map((c) => c.granted)).toEqual([true, false]);
    expect(all[0]).toMatchObject({ source: 'app_setting', noticeVersion: expect.any(String) });
    expect(await seen(other, 'consents')).toEqual([]);
    expect(await seen(visitor, 'consents')).toHaveLength(2);
    expect(await seen(admin, 'consents')).toHaveLength(2);
    expect(await auditEntries('consent.withdrawn')).toHaveLength(1);
  });

  it('clients cannot write consents directly', async () => {
    await expect(
      asClient(testPg(), visitor.uid, (sql) =>
        sql.query(
          `insert into public.consents (user_id, purpose, granted, source) values ('${visitor.uid}', 'whatsapp_updates', true, 'admin')`,
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('data requests', () => {
  it('a user files one open request per kind; retries do not duplicate', async () => {
    const operationId = opId('dr');
    const first = await call(createDataRequest, visitor, { kind: 'export', operationId });
    const retry = await call(createDataRequest, visitor, { kind: 'export', operationId });
    const again = await call(createDataRequest, visitor, { kind: 'export', operationId: opId('dr2') });
    expect(retry.id).toBe(first.id);
    expect(again).toMatchObject({ id: first.id, existing: true });
    expect(await seen(visitor, 'data_requests')).toHaveLength(1);
    expect(await seen(other, 'data_requests')).toHaveLength(0);
  });

  it('only Super Admin handles them; closed requests stay closed; nothing is deleted', async () => {
    const { id } = await call(createDataRequest, visitor, { kind: 'delete', operationId: opId('dr') });
    await expectError(
      call(updateDataRequest, visitor, { id, status: 'done', reason: 'self-service' }),
      'permission-denied',
    );
    await call(updateDataRequest, admin, { id, status: 'in_progress', reason: 'Checking records' });
    await call(updateDataRequest, admin, { id, status: 'done', reason: 'Account removed by the privacy process' });
    await expectError(
      call(updateDataRequest, admin, { id, status: 'rejected', reason: 'again' }),
      'failed-precondition',
    );
    expect((await rows('data_requests', { id }))[0]).toMatchObject({ status: 'done', handledBy: admin.uid });
    expect(await rows('profiles', { id: visitor.uid })).toHaveLength(1);
    expect(await auditEntries('data_request.updated', id)).toHaveLength(2);
  });
});

describe('WhatsApp opt-out table', () => {
  it('is reachable only by the Help Desk role', async () => {
    await testPg().transaction(async (tx) => {
      await tx.query(`select set_config('role', 'helpdesk_service', true)`);
      await tx.query(`select helpdesk.wa_set_opt_out('h1', true)`);
      await tx.query(`select helpdesk.wa_set_opt_out('h1', false)`);
    });
    const r = await testPg().query<{ opted_out: boolean }>(`select opted_out from helpdesk.wa_consents`);
    expect(r.rows).toEqual([{ opted_out: false }]);
    await expect(
      asClient(testPg(), visitor.uid, (sql) => sql.query(`select * from helpdesk.wa_consents`)),
    ).rejects.toThrow(/permission denied/);
  });
});
