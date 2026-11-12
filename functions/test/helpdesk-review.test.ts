/**
 * Phase 10 (HDP-31, after the event): the event review and the retention register, against the
 * real migrations. The register is read-only by design: HQ-11 has not approved any retention
 * period, so nothing here deletes anything and no period is proposed.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { APPROVED_DELETION_JOBS } from '@isf/shared';
import { createEvent } from '../src/events';
import { getEventReview, saveHelpdeskIncident, setHelpdeskMode } from '../src/content';
import { testPg } from './support/setup';
import { call, createUser, expectError, TEST_EVENT, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-10'), role: 'super_admin' };
const onCall: TestUser = { uid: uid('lead-10'), role: 'lead', caps: ['approveHelpdeskContent'] };
const visitor: TestUser = { uid: uid('visitor-10'), role: 'visitor' };

beforeEach(async () => {
  await testPg().exec(`
    truncate helpdesk.stage_counters, helpdesk.answer_counts, helpdesk.unmatched_counts,
      helpdesk.feedback_counts, helpdesk.scan_runs, helpdesk.runtime_modes, helpdesk.conversations;
    delete from public.helpdesk_incidents;
  `);
  for (const u of [admin, onCall, visitor]) await createUser(u);
});

/** The counters a run of the event would have left behind. */
async function seedCounters() {
  // The codes the engine really writes: S12 carries the reply outcome, uppercased (pipeline.ts).
  await testPg().query(
    `insert into helpdesk.stage_counters (event_id, minute, stage, code, channel, level, count) values
       ($1, date_trunc('minute', now()), 'S12', 'ANSWER', 'app', 'L1', 40),
       ($1, date_trunc('minute', now()), 'S12', 'ANSWER', 'website', 'L2', 10),
       ($1, date_trunc('minute', now()), 'S12', 'NOT_FOUND', 'app', 'L5', 7),
       ($1, date_trunc('minute', now()), 'S12', 'REFUSAL', 'website', 'GUARD', 3),
       ($1, date_trunc('minute', now()), 'S12', 'GREETING', 'app', 'NONE', 11),
       ($1, date_trunc('minute', now()), 'S4', 'SAFETY_ROUTE_SHOWN', 'app', '', 2),
       ($1, date_trunc('minute', now()), 'S11', 'PASS', 'app', '', 5)`,
    [TEST_EVENT.id],
  );
  await testPg().query(
    `insert into helpdesk.answer_counts (event_id, answer_id, level, channel, language, hour, count) values
       ($1, 'faq_venue', 'L1', 'app', 'en', date_trunc('hour', now()), 30),
       ($1, 'faq_venue', 'L2', 'website', 'en', date_trunc('hour', now()), 6),
       ($1, 'faq_lunch', 'L1', 'app', 'en', date_trunc('hour', now()), 14)`,
    [TEST_EVENT.id],
  );
  await testPg().query(
    `insert into helpdesk.unmatched_counts (event_id, channel, topic, hour, count) values
       ($1, 'app', 'shuttle', date_trunc('hour', now()), 9),
       ($1, 'website', 'shuttle', date_trunc('hour', now()), 4),
       ($1, 'app', 'certificates', date_trunc('hour', now()), 2)`,
    [TEST_EVENT.id],
  );
  await testPg().query(
    `insert into helpdesk.feedback_counts (event_id, answer_id, reason, hour, count) values
       ($1, 'faq_lunch', 'out_of_date', date_trunc('hour', now()), 3)`,
    [TEST_EVENT.id],
  );
}

describe('getEventReview', () => {
  it('counts what happened, names the content gaps, and lists incidents, modes and scans', async () => {
    await seedCounters();
    await call(setHelpdeskMode, admin, { mode: 'predefined_only', reason: 'Lookups slow (P4)' });
    await call(setHelpdeskMode, admin, { mode: 'normal', reason: 'Recovered' });
    await call(saveHelpdeskIncident, onCall, {
      incident: {
        playbook: 'P1',
        severity: 'major',
        status: 'resolved',
        summary: 'Wrong venue answer',
        detail: 'Republished.',
        traceId: 'trace-review-1',
        packVersion: 7,
        modeUsed: 'normal',
        review: null,
      },
    });
    await testPg().query(`insert into helpdesk.scan_runs (event_id, overall, results) values ($1, 'FAIL', $2::jsonb)`, [
      TEST_EVENT.id,
      JSON.stringify({ lines: [{ area: 'LOOKUP', eventId: TEST_EVENT.id, status: 'FAIL', detail: 'slow' }] }),
    ]);

    const r = await call(getEventReview, admin, {});
    expect(r).toMatchObject({ eventId: TEST_EVENT.id, eventName: TEST_EVENT.name });
    // The 11 greetings are not questions, so they are not counted as asked.
    expect(r.totals).toEqual({ asked: 60, answered: 50, notFound: 7, refused: 3, safety: 2, handovers: 5 });
    expect(r.byChannel).toEqual([
      { channel: 'app', asked: 47 },
      // 10 answered plus the 3 refused: a refused question was still asked.
      { channel: 'website', asked: 13 },
    ]);
    // Most used first, both levels of the same answer added together.
    expect(r.topAnswers).toEqual([
      { answerId: 'faq_venue', count: 36 },
      { answerId: 'faq_lunch', count: 14 },
    ]);
    // The to-write list for the next event: one line per topic, both channels added together.
    expect(r.unmatched).toEqual([
      { topic: 'shuttle', channel: 'app, website', count: 13 },
      { topic: 'certificates', channel: 'app', count: 2 },
    ]);
    expect(r.feedback).toEqual([{ answerId: 'faq_lunch', reason: 'out_of_date', count: 3 }]);
    expect(r.incidents).toHaveLength(1);
    expect(r.incidents[0]).toMatchObject({ playbook: 'P1', status: 'resolved' });
    // Newest first, and the reason is kept with each switch.
    expect(r.modeSwitches.map((m) => [m.mode, m.previous, m.reason])).toEqual([
      ['normal', 'predefined_only', 'Recovered'],
      ['predefined_only', 'normal', 'Lookups slow (P4)'],
    ]);
    expect(r.scans[0]).toMatchObject({ overall: 'FAIL', failing: ['LOOKUP'] });
  });

  it('works for an event where nothing happened', async () => {
    const r = await call(getEventReview, onCall, {});
    expect(r.totals).toEqual({ asked: 0, answered: 0, notFound: 0, refused: 0, safety: 0, handovers: 0 });
    expect(r.unmatched).toEqual([]);
    expect(r.incidents).toEqual([]);
  });

  it('refuses anyone outside the Help Desk roles', async () => {
    await expectError(call(getEventReview, visitor, {}), 'permission-denied');
  });
});

describe('the retention register (HQ-11 still open)', () => {
  it('reports every store with its row count and the decision it waits for, and deletes nothing', async () => {
    await seedCounters();
    const before = await testPg().query(`select count(*)::int as n from helpdesk.unmatched_counts`);
    const r = await call(getEventReview, admin, {});

    const tables = r.retention.map((x) => x.table);
    // Every store that outlives the event is listed, or the owner approves periods against a short list.
    for (const t of [
      'helpdesk.conversations',
      'helpdesk.wa_takeovers',
      'helpdesk.wa_takeover_messages',
      'helpdesk.wa_outbound',
      'helpdesk.wa_sessions',
      'helpdesk.wa_inbound',
      'helpdesk.failures',
      'helpdesk.stage_counters',
      'helpdesk.answer_counts',
      'helpdesk.feedback_counts',
      'helpdesk.unmatched_counts',
      'helpdesk.rate_buckets',
      'helpdesk.scan_runs',
      'helpdesk.abuse_events',
      'public.helpdesk_incidents',
    ]) {
      expect(tables).toContain(t);
    }
    for (const row of r.retention) {
      expect(row.decision).toMatch(/HQ-11|HQ-29/);
      expect(typeof row.rows).toBe('number');
    }
    // Counting never deletes.
    expect(await testPg().query(`select count(*)::int as n from helpdesk.unmatched_counts`)).toEqual(before);
  });

  it('the only deletion job in the database is the approved takeover purge (HQ-29)', async () => {
    const fns = await testPg().query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'helpdesk' and (p.proname ilike '%purge%' or p.proname ilike '%retention%' or p.proname ilike '%delete%')`,
    );
    expect(fns.rows.map((f) => `helpdesk.${f.proname}`)).toEqual([...APPROVED_DELETION_JOBS]);
  });
});

describe('cloning an event for the next one (HDP-15)', () => {
  it('carries the golden set over with its answer ids remapped to the new event', async () => {
    await testPg().query(
      `insert into public.faqs (id, question, answer, sort_order, published, status, version, event_id)
       values ('venue', 'Where?', 'Here.', 1, true, 'published', 1, $1)`,
      [TEST_EVENT.id],
    );
    await testPg().query(
      `insert into helpdesk.golden_questions (id, event_id, question, channel, audience, expect, answer_id) values
         ('g-venue', $1, 'Where is it?', 'app', 'public', 'answer', 'faq_venue'),
         ('g-safety', $1, 'someone fainted', 'app', 'public', 'safety', null)`,
      [TEST_EVENT.id],
    );

    const next = {
      id: 'isf-next-2027',
      name: 'ISF Next 2027',
      organiser: 'ISF',
      host: 'GIET University',
      scheduleFrom: '2027-03-09',
      startDate: '2027-03-10',
      endDate: '2027-03-11',
      cloneFrom: TEST_EVENT.id,
    };
    const created = await call(createEvent, admin, next);
    expect(created.cloned).toMatchObject({ goldenQuestions: 2 });

    const rows = await testPg().query<{ id: string; answer_id: string | null }>(
      `select id, answer_id from helpdesk.golden_questions where event_id = $1 order by id`,
      [next.id],
    );
    expect(rows.rows).toEqual([
      // The FAQ was cloned as `<new event>-venue`, so the pack id it must reach moves with it.
      { id: 'g-safety', answer_id: null },
      { id: 'g-venue', answer_id: 'faq_isf-next-2027-venue' },
    ]);
    // The finished event keeps its own set.
    const old = await testPg().query(`select count(*)::int as n from helpdesk.golden_questions where event_id = $1`, [
      TEST_EVENT.id,
    ]);
    expect(old.rows).toEqual([{ n: 2 }]);
  });
});
