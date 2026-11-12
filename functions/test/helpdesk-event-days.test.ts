/**
 * Phase 9 (HDP-31, event days): the running-mode switch (HDP-11 section 4) and the incident log
 * (HDP-23), against the real migrations. Synthetic data only.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { reviewOverdue, type HelpdeskIncident } from '@isf/shared';
import { getHelpdeskHealth, listHelpdeskIncidents, saveHelpdeskIncident, setHelpdeskMode } from '../src/content';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { auditEntries, call, createUser, expectError, TEST_EVENT, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-9'), role: 'super_admin' };
const onCall: TestUser = { uid: uid('lead-9'), role: 'lead', caps: ['approveHelpdeskContent'] };
const visitor: TestUser = { uid: uid('visitor-9'), role: 'visitor' };

beforeEach(async () => {
  await testPg().exec(`truncate helpdesk.runtime_modes; delete from public.helpdesk_incidents;`);
  for (const u of [admin, onCall, visitor]) await createUser(u);
});

describe('setHelpdeskMode (HDP-11 section 4)', () => {
  it('starts normal, switches with a reason, and shows the mode on the health board', async () => {
    expect((await call(getHelpdeskHealth, admin, {})).events[0]).toMatchObject({ mode: 'normal' });

    const r = await call(setHelpdeskMode, admin, { mode: 'contacts_only', reason: 'Drill: suspected leak (P6)' });
    expect(r).toMatchObject({ mode: 'contacts_only' });
    const row = (
      await testPg().query<{ mode: string; reason: string }>(
        `select mode, reason from helpdesk.runtime_modes where event_id = $1`,
        [TEST_EVENT.id],
      )
    ).rows[0];
    expect(row).toEqual({ mode: 'contacts_only', reason: 'Drill: suspected leak (P6)' });
    const health = await call(getHelpdeskHealth, onCall, {});
    expect(health.events[0]).toMatchObject({ mode: 'contacts_only', modeReason: 'Drill: suspected leak (P6)' });

    // Back to normal, same operation.
    await call(setHelpdeskMode, admin, { mode: 'normal', reason: 'Drill over' });
    expect((await call(getHelpdeskHealth, admin, {})).events[0]).toMatchObject({ mode: 'normal' });
  });

  it('is audited with the mode and the reason (HDP-19 section 2)', async () => {
    await call(setHelpdeskMode, admin, { mode: 'predefined_only', reason: 'Lookups slow (P4)' });
    const entries = await auditEntries('helpdesk.mode_set');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      entityType: 'event',
      entityId: TEST_EVENT.id,
      details: { mode: 'predefined_only', previous: 'normal', reason: 'Lookups slow (P4)' },
    });
  });

  it('only Super Admin switches it, and the reason is required', async () => {
    await expectError(
      call(setHelpdeskMode, onCall, { mode: 'contacts_only', reason: 'not allowed' }),
      'permission-denied',
    );
    await expectError(
      call(setHelpdeskMode, visitor, { mode: 'contacts_only', reason: 'not allowed' }),
      'permission-denied',
    );
    await expectError(call(setHelpdeskMode, admin, { mode: 'contacts_only', reason: '' }), 'invalid-argument');
    expect((await testPg().query(`select 1 from helpdesk.runtime_modes`)).rows).toEqual([]);
  });
});

describe('the incident log (HDP-23, the phase exit)', () => {
  const open = {
    playbook: 'P1' as const,
    severity: 'major' as const,
    status: 'open' as const,
    summary: 'Wrong venue answer reported at the desk',
    detail: 'Reported 10:05. Trace from the app.',
    traceId: 'trace-abc-123',
    packVersion: 7,
    modeUsed: null,
    review: null,
  };

  it('records an incident, updates it, and refuses "reviewed" without the review', async () => {
    const created = await call(saveHelpdeskIncident, onCall, { incident: open });
    expect(created.id).toBeTruthy();

    await expectError(
      call(saveHelpdeskIncident, onCall, {
        incident: { ...open, id: created.id, status: 'reviewed', review: null },
      }),
      'invalid-argument',
      /review/i,
    );

    await call(saveHelpdeskIncident, onCall, {
      incident: { ...open, id: created.id, status: 'resolved', detail: 'Content owner republished 10:21.' },
    });
    const resolved = (await call(listHelpdeskIncidents, onCall, {})).incidents[0]!;
    expect(resolved).toMatchObject({
      id: created.id,
      status: 'resolved',
      playbook: 'P1',
      traceId: 'trace-abc-123',
      detail: 'Content owner republished 10:21.',
    });
    expect(resolved.resolvedAt).toBeTruthy();

    await call(saveHelpdeskIncident, onCall, {
      incident: { ...open, id: created.id, status: 'reviewed', review: 'Found in 4 min; added a golden question.' },
    });
    const reviewed = (await call(listHelpdeskIncidents, admin, {})).incidents[0]!;
    expect(reviewed).toMatchObject({ status: 'reviewed', review: 'Found in 4 min; added a golden question.' });
    expect(reviewed.reviewedAt).toBeTruthy();
    // Three saves: opened, resolved, reviewed. The rejected one wrote nothing.
    expect(await auditEntries('helpdesk.incident_saved')).toHaveLength(3);
  });

  it('is not readable or writable by a visitor, through the api or the table', async () => {
    await call(saveHelpdeskIncident, onCall, { incident: open });
    await expectError(call(listHelpdeskIncidents, visitor, {}), 'permission-denied');
    await expectError(call(saveHelpdeskIncident, visitor, { incident: open }), 'permission-denied');
    const rows = await asClient(testPg(), visitor.uid, (sql) => sql.query(`select id from public.helpdesk_incidents`));
    expect(rows).toEqual([]);
    await expect(
      asClient(testPg(), visitor.uid, (sql) =>
        sql.query(
          `insert into public.helpdesk_incidents (event_id, playbook, severity, summary)
                   values ($1, 'P1', 'minor', 'sneaky')`,
          [TEST_EVENT.id],
        ),
      ),
    ).rejects.toThrow(/permission denied|row-level security/);
  });

  it('flags a review that is past the 3-day deadline (HDP-23 section 4)', () => {
    const base = { status: 'resolved', resolvedAt: new Date('2026-12-18T10:00:00Z').toISOString() };
    expect(reviewOverdue({ ...base } as HelpdeskIncident, new Date('2026-12-20T10:00:00Z'))).toBe(false);
    expect(reviewOverdue({ ...base } as HelpdeskIncident, new Date('2026-12-22T10:00:00Z'))).toBe(true);
    expect(reviewOverdue({ ...base, status: 'reviewed' } as HelpdeskIncident, new Date('2026-12-30T10:00:00Z'))).toBe(
      false,
    );
  });
});
