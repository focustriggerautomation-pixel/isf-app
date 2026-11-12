/**
 * Phase 8 (HDP-31, launch): the Help Desk health board (HDP-26 N-08, HDP-23 section 2) read
 * through the api, so the on-call team never needs the ops secret or curl. Synthetic data only.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { getHelpdeskHealth } from '../src/content';
import { testPg } from './support/setup';
import { call, createUser, expectError, TEST_EVENT, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-8'), role: 'super_admin' };
const onCall: TestUser = { uid: uid('lead-8'), role: 'lead', caps: ['approveHelpdeskContent'] };
const visitor: TestUser = { uid: uid('visitor-8'), role: 'visitor' };

const scanLines = [
  { area: 'DB', eventId: null, status: 'PASS', detail: 'helpdesk schema read in 4 ms', owner: 'Backend on-call' },
  {
    area: 'PACK',
    eventId: TEST_EVENT.id,
    status: 'FAIL',
    detail: 'v9 rejected: PACK_RULES_FAILED',
    owner: 'Content owner',
  },
  { area: 'WHATSAPP', eventId: null, status: 'SKIP', detail: 'no number yet (HQ-14)', owner: 'Owner' },
];

beforeEach(async () => {
  await testPg().exec(`truncate helpdesk.scan_runs, helpdesk.failures`);
  for (const u of [admin, onCall, visitor]) await createUser(u);
});

describe('getHelpdeskHealth', () => {
  it('reports no scan yet, and the event with no active pack', async () => {
    const h = await call(getHelpdeskHealth, admin, {});
    expect(h.scan).toBeNull();
    expect(h.failures).toEqual([]);
    expect(h.events).toEqual([
      {
        eventId: TEST_EVENT.id,
        eventName: TEST_EVENT.name,
        activePackVersion: null,
        newestRelease: null,
        // No row in helpdesk.runtime_modes means normal (HDP-11 section 4).
        mode: 'normal',
        modeReason: null,
        modeSetAt: null,
      },
    ]);
  });

  it('returns the newest scan with its lines, recent failure codes and each event pack state', async () => {
    await testPg().query(
      `insert into helpdesk.scan_runs (at, event_id, overall, results) values
         (now() - interval '2 hours', $1, 'PASS', '{"lines":[]}'::jsonb),
         (now() - interval '4 minutes', $1, 'FAIL', $2::jsonb)`,
      [TEST_EVENT.id, JSON.stringify({ at: new Date().toISOString(), overall: 'FAIL', lines: scanLines })],
    );
    await testPg().query(
      `insert into helpdesk.failures (trace_id, event_id, channel, stage, code, at) values
         ('t1', $1, 'app', 'S8', 'LOOKUP_TIMEOUT', now() - interval '3 minutes'),
         ('t2', $1, 'app', 'S8', 'LOOKUP_TIMEOUT', now() - interval '5 minutes'),
         ('t3', $1, 'website', 'PL', 'DB_UNREACHABLE', now() - interval '10 minutes'),
         ('t4', $1, 'app', 'S6', 'OLD', now() - interval '5 hours')`,
      [TEST_EVENT.id],
    );
    await testPg().query(
      `insert into helpdesk.pack_releases (event_id, pack_version, path, content_hash, size_bytes, status)
       values ($1, 8, 'p/v8.json', 'sha256:x', 10, 'active'), ($1, 9, 'p/v9.json', 'sha256:y', 10, 'rejected')`,
      [TEST_EVENT.id],
    );
    await testPg().query(`insert into helpdesk.active_packs (event_id, pack_version) values ($1, 8)`, [TEST_EVENT.id]);

    const h = await call(getHelpdeskHealth, onCall, {});
    expect(h.scan).toMatchObject({ overall: 'FAIL', lines: scanLines });
    expect(h.scanAgeMinutes).toBeLessThan(10);
    // Only the last hour, most frequent first; the 5-hour-old code is not listed.
    expect(h.failures).toEqual([
      { code: 'LOOKUP_TIMEOUT', count: 2 },
      { code: 'DB_UNREACHABLE', count: 1 },
    ]);
    expect(h.events).toEqual([
      {
        eventId: TEST_EVENT.id,
        eventName: TEST_EVENT.name,
        activePackVersion: 8,
        newestRelease: { packVersion: 9, status: 'rejected', errorCode: null },
        mode: 'normal',
        modeReason: null,
        modeSetAt: null,
      },
    ]);
  });

  it('is for Super Admin and the on-call roles, never a visitor', async () => {
    await expectError(call(getHelpdeskHealth, visitor, {}), 'permission-denied');
  });
});
