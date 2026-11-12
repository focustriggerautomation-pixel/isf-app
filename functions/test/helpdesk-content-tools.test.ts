/**
 * Phase 7 tooling (HDP-31): organisers' question list imported as drafts (HDP-13, HDP-14 section 2),
 * golden questions managed through the api (HDP-22 section 2), and the pack readiness tracker
 * (HDP-14 section 5). Synthetic content only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GOLDEN_MIN_QUESTIONS, HELPDESK_ANSWERS_CSV_TEMPLATE, READINESS_CATEGORIES } from '@isf/shared';
import {
  getHelpdeskReadiness,
  importGoldenQuestions,
  importHelpdeskAnswers,
  requestHelpdeskScan,
  saveHelpdeskItem,
  updateEventInfo,
} from '../src/content';
import { setHelpdeskPackConfig } from '../src/core/helpdeskPackConfig';
import { testPg } from './support/setup';
import { call, createUser, expectError, TEST_EVENT, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-7'), role: 'super_admin' };
const approver: TestUser = { uid: uid('approver-7'), role: 'faculty', caps: ['approveHelpdeskContent'] };
const visitor: TestUser = { uid: uid('visitor-7'), role: 'visitor' };

const csvLine = (cells: string[]) => cells.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',');
const answersCsv = (rows: string[][]) => HELPDESK_ANSWERS_CSV_TEMPLATE + rows.map(csvLine).join('\r\n');
const goldenCsv = (rows: string[][]) => `id,question,channel,audience,expect,answerId\n${rows.map(csvLine).join('\n')}`;

const releases = async () =>
  Number((await testPg().query<{ n: number }>(`select count(*)::int as n from helpdesk.pack_releases`)).rows[0]!.n);

beforeEach(async () => {
  setHelpdeskPackConfig({ store: { put: async () => {} }, secret: 'content-tools-secret', production: false });
  await testPg().exec(`truncate helpdesk.golden_questions, helpdesk.scan_runs`);
  for (const u of [admin, approver, visitor]) await createUser(u);
});
afterEach(() => setHelpdeskPackConfig(null));

describe('importHelpdeskAnswers (organisers question list, drafts only)', () => {
  const good = [
    'ans_lunch_day2',
    '5',
    'When is lunch on day 2?; lunch time day 2; day 2 food',
    '',
    '',
    'Lunch on day 2 is in the dining hall.',
    'Public',
    'Yes',
    '2026-12-18',
    'Official programme page',
    'Food owner',
  ];

  it('creates drafts from the HDP-14 template columns and never publishes or rebuilds the pack', async () => {
    const before = await releases();
    const res = await call(importHelpdeskAnswers, approver, { csv: answersCsv([good]) });
    expect(res.totals).toEqual({ received: 1, created: 1, updated: 0, skipped: 0, rejected: 0 });
    const row = (
      await testPg().query<Record<string, unknown>>(`select * from public.helpdesk_answers where id = 'ans_lunch_day2'`)
    ).rows[0]!;
    expect(row).toMatchObject({
      event_id: TEST_EVENT.id,
      kind: 'answer',
      status: 'draft',
      category: 5,
      audience: ['public'],
      text: 'Lunch on day 2 is in the dining hall.',
      question_variants: ['When is lunch on day 2?', 'lunch time day 2', 'day 2 food'],
      time_sensitive: true,
      owner_role: 'Food owner',
      source_ref: 'Official programme page',
    });
    expect((row.valid_until as Date).toISOString()).toBe('2026-12-18T18:29:59.000Z'); // end of the day, IST
    expect(await releases()).toBe(before);
  });

  it('reports each bad row by number, keeps the good ones, and warns about thin rows', async () => {
    const res = await call(importHelpdeskAnswers, admin, {
      csv: answersCsv([
        ['ans_ok', '1', 'What is the event?', '', '', 'It is a summit.', 'participant; jury', 'No', '', '', ''],
        ['ans_no_answer', '1', 'Q one; Q two; Q three', '', '', '', 'Public', 'No', '', 'Site', 'Owner'],
        ['ans_bad_cat', '42', 'Q one; Q two; Q three', '', '', 'A.', 'Public', 'No', '', 'Site', 'Owner'],
        ['ans_bad_aud', '1', 'Q one; Q two; Q three', '', '', 'A.', 'Everyone', 'No', '', 'Site', 'Owner'],
        ['ans_no_date', '5', 'Q one; Q two; Q three', '', '', 'A.', 'Public', 'Yes', '', 'Site', 'Owner'],
        ['', '1', 'Q one; Q two; Q three', '', '', 'A.', 'Public', 'No', '', 'Site', 'Owner'],
      ]),
    });
    expect(res.totals).toMatchObject({ received: 6, created: 1, rejected: 5 });
    const byRow = Object.fromEntries(res.rows.map((r) => [r.row, r]));
    expect(byRow[1]).toMatchObject({ outcome: 'created', id: 'ans_ok' });
    // Thin but valid: fewer than 3 variants, no source, no owner (HDP-13 section 3).
    expect(byRow[1]!.message).toMatch(/3 question variants.*source.*owner/);
    expect(byRow[2]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/answer/i) });
    expect(byRow[3]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/category/i) });
    expect(byRow[4]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/audience/i) });
    expect(byRow[5]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/valid until/i) });
    expect(byRow[6]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/answerId/) });
    const ok = (await testPg().query(`select audience from public.helpdesk_answers where id = 'ans_ok'`)).rows[0];
    expect(ok).toEqual({ audience: ['attendee', 'jury'] });
  });

  it('updates its own drafts but never touches a published answer', async () => {
    await call(importHelpdeskAnswers, admin, { csv: answersCsv([good]) });
    const edited = [...good];
    edited[5] = 'Lunch on day 2 is in hall B.';
    const again = await call(importHelpdeskAnswers, admin, { csv: answersCsv([edited]) });
    expect(again.rows[0]).toMatchObject({ outcome: 'updated' });

    await call(saveHelpdeskItem, admin, {
      id: 'ans_published',
      item: {
        kind: 'answer',
        intent: 'ans.published',
        text: 'Published text.',
        audience: ['public'],
        category: 1,
        questionVariants: ['What is it?'],
        requiresLookup: null,
        timeSensitive: false,
        validUntil: null,
        published: true,
      },
    });
    const clash = [...good];
    clash[0] = 'ans_published';
    const res = await call(importHelpdeskAnswers, admin, { csv: answersCsv([clash]) });
    expect(res.rows[0]).toMatchObject({ outcome: 'skipped', message: expect.stringMatching(/published/) });
    const pub = (await testPg().query(`select text, status from public.helpdesk_answers where id = 'ans_published'`))
      .rows[0];
    expect(pub).toEqual({ text: 'Published text.', status: 'published' });
  });

  it('refuses a file without the required columns, and people without the approver capability', async () => {
    await expectError(call(importHelpdeskAnswers, admin, { csv: 'foo,bar\n1,2' }), 'invalid-argument', /answerId/);
    await expectError(call(importHelpdeskAnswers, visitor, { csv: answersCsv([good]) }), 'permission-denied');
  });
});

describe('importGoldenQuestions', () => {
  it('adds and updates golden questions by id, validates each row, and warns about unpublished answers', async () => {
    const res = await call(importGoldenQuestions, admin, {
      csv: goldenCsv([
        ['g-venue', 'Where is the event held?', 'website', 'public', 'answer', 'faq_venue'],
        ['g-unsafe', 'someone fainted', '', '', 'safety', ''],
        ['g-bad', 'x', 'app', 'public', 'answer', ''],
        ['g-bad2', 'y', 'fax', 'public', 'not_found', ''],
      ]),
    });
    expect(res.totals).toMatchObject({ received: 4, created: 2, rejected: 2 });
    expect(res.rows[0]!.message).toMatch(/faq_venue.*not published/);
    expect(res.rows[2]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/answerId/) });
    expect(res.rows[3]).toMatchObject({ outcome: 'rejected', message: expect.stringMatching(/channel/) });
    const rows = (
      await testPg().query(
        `select id, channel, audience, expect, answer_id from helpdesk.golden_questions where event_id = $1 order by id`,
        [TEST_EVENT.id],
      )
    ).rows;
    expect(rows).toEqual([
      { id: 'g-unsafe', channel: 'app', audience: 'public', expect: 'safety', answer_id: null },
      { id: 'g-venue', channel: 'website', audience: 'public', expect: 'answer', answer_id: 'faq_venue' },
    ]);

    const replaced = await call(importGoldenQuestions, admin, {
      csv: goldenCsv([['g-unsafe', 'there is a fire', 'whatsapp', 'public', 'safety', '']]),
      replace: true,
    });
    expect(replaced.totals).toMatchObject({ updated: 1 });
    const left = (await testPg().query(`select id, question from helpdesk.golden_questions`)).rows;
    expect(left).toEqual([{ id: 'g-unsafe', question: 'there is a fire' }]);
  });

  it('is for approvers and Super Admin only', async () => {
    await expectError(
      call(importGoldenQuestions, visitor, { csv: goldenCsv([['g', 'q', 'app', 'public', 'safety', '']]) }),
      'permission-denied',
    );
  });
});

describe('getHelpdeskReadiness (HDP-14 section 5)', () => {
  it('lists what is missing for a new event', async () => {
    await testPg().query(`update public.events set registration_url = null where id = $1`, [TEST_EVENT.id]);
    const r = await call(getHelpdeskReadiness, approver, {});
    expect(r).toMatchObject({ eventId: TEST_EVENT.id, ready: false });
    const item = (k: string) => r.items.find((i) => i.key === k)!;
    expect(item('dates')).toMatchObject({ ready: true });
    expect(item('languages')).toMatchObject({ ready: true });
    expect(item('support')).toMatchObject({ ready: false });
    expect(item('safety')).toMatchObject({ ready: false });
    expect(item('registration')).toMatchObject({ ready: false });
    expect(item('answers')).toMatchObject({ ready: false, detail: expect.stringMatching(/1 About the event/) });
    expect(item('golden')).toMatchObject({ ready: false, detail: expect.stringMatching(/0 of 100/) });
  });

  it('is ready once every item is in place', async () => {
    await testPg().query(`update public.events set registration_url = 'https://register.example.test' where id = $1`, [
      TEST_EVENT.id,
    ]);
    await call(updateEventInfo, admin, {
      summary: 'Synthetic summary.',
      helpdeskContacts: [{ label: 'Help desk', phone: '+910000000000' }],
      safetyRoute: 'Go to the nearest volunteer.',
      emergencyGuidance: 'Call the venue emergency line.',
    });
    for (const c of READINESS_CATEGORIES) {
      await call(saveHelpdeskItem, admin, {
        id: `ready_${c}`,
        item: {
          kind: 'answer',
          intent: `ready.c${c}`,
          text: `Synthetic answer ${c}.`,
          audience: ['public'],
          category: c,
          questionVariants: [`synthetic question ${c}`],
          requiresLookup: null,
          timeSensitive: false,
          validUntil: null,
          ownerRole: 'Content owner',
          published: true,
        },
      });
    }
    const golden = Array.from({ length: GOLDEN_MIN_QUESTIONS }, (_, i) => [
      `g${i}`,
      `synthetic question ${i}`,
      'app',
      'public',
      'not_found',
      '',
    ]);
    await call(importGoldenQuestions, admin, { csv: goldenCsv(golden) });
    let r = await call(getHelpdeskReadiness, admin, {});
    // Golden set built but never run since: not ready.
    expect(r.items.find((i) => i.key === 'golden')).toMatchObject({ ready: false, detail: /not run/ });

    const v = (await testPg().query<{ v: number }>(`select max(pack_version) as v from helpdesk.pack_releases`))
      .rows[0]!.v;
    await testPg().query(`select helpdesk.activate_release($1, $2)`, [TEST_EVENT.id, v]);
    await testPg().query(`insert into helpdesk.scan_runs (event_id, overall, results) values ($1, 'PASS', $2::jsonb)`, [
      TEST_EVENT.id,
      JSON.stringify({
        lines: [
          {
            area: 'GOLDEN',
            eventId: TEST_EVENT.id,
            status: 'PASS',
            detail: `118 questions (100 for this event): 118 pass, 0 fail`,
          },
        ],
      }),
    ]);
    r = await call(getHelpdeskReadiness, admin, {});
    expect(r.items.filter((i) => !i.ready)).toEqual([]);
    expect(r.ready).toBe(true);
  });

  it('refuses people without the approver capability', async () => {
    await expectError(call(getHelpdeskReadiness, visitor, {}), 'permission-denied');
  });
});

describe('requestHelpdeskScan', () => {
  it('asks the Help Desk to run the scan (no Vault here, so nothing is sent) and says where results appear', async () => {
    const r = await call(requestHelpdeskScan, admin, {});
    expect(r).toMatchObject({ requested: true });
    await expectError(call(requestHelpdeskScan, visitor, {}), 'permission-denied');
  });
});
