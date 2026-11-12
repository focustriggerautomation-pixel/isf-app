/**
 * Jury evaluation: round set-up rules, juror scoring and its guards,
 * conflicts, reopening, export, and what each role can read under RLS.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/core/db';
import {
  declareJuryConflict,
  deleteJuryCriterion,
  deleteJuryEntry,
  exportJuryResults,
  importJuryEntries,
  reopenJuryScore,
  saveJuryScore,
  setJuryPanel,
  setJuryRoundStatus,
  upsertJuryCriterion,
  upsertJuryEntry,
  upsertJuryRound,
} from '../src/jury';
import { createAssistanceRequest } from '../src/assignments';
import { createRegistration } from '../src/registrations';
import { createTask } from '../src/tasks';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import {
  approve,
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  outbox,
  row,
  seedTeams,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const juror1: TestUser = { uid: uid('jury-1'), role: 'jury', displayName: 'Dr Mehta' };
const juror2: TestUser = { uid: uid('jury-2'), role: 'jury', displayName: 'Ms Iyer' };
const outsideJuror: TestUser = { uid: uid('jury-3'), role: 'jury' };
const suspendedJuror: TestUser = { uid: uid('jury-4'), role: 'jury', status: 'suspended' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead', scope: { leadTeamIds: ['food'] } };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const founder2: TestUser = { uid: uid('visitor-2'), role: 'visitor' };

const as = <T>(user: TestUser, work: (sql: Sql) => Promise<T>) => asClient(testPg(), user.uid, work);
const visible = (user: TestUser, table: string) =>
  as(user, (sql) => sql.query(`select * from public.${table}`)).then((r) => r.length);

interface Setup {
  roundId: string;
  innovation: string;
  market: string;
  agri: string;
  blue: string;
}

/** A round with two criteria (60/40), two startups and a two-juror panel, still in set-up. */
async function setUpRound(): Promise<Setup> {
  const { roundId } = await call(upsertJuryRound, admin, { name: 'Pitch round 1', description: 'Day 2 pitches' });
  const { criterionId: innovation } = await call(upsertJuryCriterion, admin, {
    roundId,
    name: 'Innovation',
    weight: 60,
  });
  const { criterionId: market } = await call(upsertJuryCriterion, admin, {
    roundId,
    name: 'Market',
    weight: 40,
    maxScore: 5,
    sortOrder: 1,
  });
  const { entryId: agri } = await call(upsertJuryEntry, admin, { roundId, name: 'AgriSense', sector: 'Agritech' });
  const { entryId: blue } = await call(upsertJuryEntry, admin, { roundId, name: 'BlueLoop', pitchOrder: 2 });
  await call(setJuryPanel, admin, { roundId, jurorIds: [juror1.uid, juror2.uid] });
  return { roundId, innovation, market, agri, blue };
}

async function openRound(): Promise<Setup> {
  const s = await setUpRound();
  await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'open' });
  return s;
}

beforeEach(async () => {
  await seedTeams();
  await Promise.all([admin, juror1, juror2, outsideJuror, suspendedJuror, lead, visitor, founder2].map(createUser));
});

describe('round set-up', () => {
  it('is for Super Admins only', async () => {
    await expectError(call(upsertJuryRound, juror1, { name: 'Finals' }), 'permission-denied');
    await expectError(call(upsertJuryRound, lead, { name: 'Finals' }), 'permission-denied');
    await expectError(call(upsertJuryRound, null, { name: 'Finals' }), 'unauthenticated');
    const { roundId } = await call(upsertJuryRound, admin, { name: 'Finals' });
    expect(await row('jury_rounds', { id: roundId })).toMatchObject({ name: 'Finals', status: 'draft' });
    expect(await auditEntries('jury.round_created', roundId)).toHaveLength(1);
  });

  it('keeps criterion weights at or under 100%', async () => {
    const { roundId } = await call(upsertJuryRound, admin, { name: 'Finals' });
    await call(upsertJuryCriterion, admin, { roundId, name: 'Innovation', weight: 70 });
    await expectError(
      call(upsertJuryCriterion, admin, { roundId, name: 'Market', weight: 40 }),
      'failed-precondition',
      /110%/,
    );
    const res = await call(upsertJuryCriterion, admin, { roundId, name: 'Market', weight: 30 });
    expect(res.weightTotal).toBe(100);
  });

  it('only opens a complete round', async () => {
    const { roundId } = await call(upsertJuryRound, admin, { name: 'Finals' });
    const open = () => call(setJuryRoundStatus, admin, { roundId, status: 'open' });
    await expectError(open(), 'failed-precondition', /criterion/);
    await call(upsertJuryCriterion, admin, { roundId, name: 'Innovation', weight: 50 });
    await expectError(open(), 'failed-precondition', /50%/);
    await call(upsertJuryCriterion, admin, { roundId, name: 'Team', weight: 50 });
    await expectError(open(), 'failed-precondition', /startup/);
    await call(upsertJuryEntry, admin, { roundId, name: 'AgriSense' });
    await expectError(open(), 'failed-precondition', /jury member/);
    await call(setJuryPanel, admin, { roundId, jurorIds: [juror1.uid] });
    await expect(open()).resolves.toEqual({ status: 'open', changed: true });
    const [n] = await outbox('jury_round_opened');
    expect(n?.recipientUids).toEqual([juror1.uid]);
  });

  it('accepts only active Jury Members on the panel', async () => {
    const { roundId } = await call(upsertJuryRound, admin, { name: 'Finals' });
    for (const bad of [lead, visitor, suspendedJuror]) {
      await expectError(
        call(setJuryPanel, admin, { roundId, jurorIds: [bad.uid] }),
        'failed-precondition',
        /Jury Member/,
      );
    }
    await expect(call(setJuryPanel, admin, { roundId, jurorIds: [juror1.uid, juror1.uid] })).resolves.toMatchObject({
      jurorIds: [juror1.uid],
    });
  });

  it('freezes criteria once the round opens, and returns to set-up only before any scoring', async () => {
    const s = await openRound();
    await expectError(
      call(upsertJuryCriterion, admin, { roundId: s.roundId, criterionId: s.market, name: 'Market', weight: 40 }),
      'failed-precondition',
      /set up/,
    );
    await expectError(call(deleteJuryCriterion, admin, { criterionId: s.market }), 'failed-precondition');
    await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'draft' });
    await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'open' });
    await call(saveJuryScore, juror1, { entryId: s.agri, marks: { [s.innovation]: 5 } });
    await expectError(
      call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'draft' }),
      'failed-precondition',
      /started scoring/,
    );
  });

  it('removes a startup only before anyone scores it, and nothing once closed', async () => {
    const s = await openRound();
    await call(saveJuryScore, juror1, { entryId: s.agri, marks: {} });
    await expectError(call(deleteJuryEntry, admin, { entryId: s.agri }), 'failed-precondition', /already scored/);
    await expect(call(deleteJuryEntry, admin, { entryId: s.blue })).resolves.toEqual({ ok: true });
    await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'closed' });
    await expectError(
      call(upsertJuryEntry, admin, { roundId: s.roundId, name: 'Late' }),
      'failed-precondition',
      /closed/,
    );
    await expectError(call(setJuryPanel, admin, { roundId: s.roundId, jurorIds: [] }), 'failed-precondition');
  });

  it('imports approved registrations as one entry per startup', async () => {
    const { roundId } = await call(upsertJuryRound, admin, { name: 'Finals' });
    const reg = async (user: TestUser, fullName: string, organisation: string) =>
      (
        await call(createRegistration, user, {
          operationId: opId('reg'),
          fullName,
          category: 'startup_founder',
          organisation,
          phone: '+919876543210',
        })
      ).registrationId;
    const r1 = await reg(visitor, 'Asha Rao', 'AgriSense');
    const r2 = await reg(founder2, 'Ravi Das', 'agrisense');
    const pending = (
      await call(createRegistration, admin, {
        operationId: opId('reg'),
        fullName: 'Pending Person',
        category: 'startup_founder',
        organisation: 'Waitlist Co',
        phone: '+919876543211',
      })
    ).registrationId;
    await approve(admin, r1);
    await approve(admin, r2);
    const res = await call(importJuryEntries, admin, { roundId, registrationIds: [r1, r2, pending] });
    expect(res).toEqual({ created: 1, updated: 0, skipped: 0, notApproved: 1 });
    const entry = await row<{ name: string; teamNames: string; registrationIds: string[] }>('jury_entries', {
      roundId,
    });
    expect(entry).toMatchObject({ name: 'AgriSense', teamNames: 'Asha Rao, Ravi Das' });
    expect(entry?.registrationIds).toHaveLength(2);
    await expect(call(importJuryEntries, admin, { roundId, registrationIds: [r1] })).resolves.toMatchObject({
      created: 0,
      skipped: 1,
    });
  });
});

describe('scoring', () => {
  it('saves drafts, then submits a complete, final evaluation', async () => {
    const s = await openRound();
    const draft = await call(saveJuryScore, juror1, {
      entryId: s.agri,
      marks: { [s.innovation]: 8 },
      comment: 'Strong',
    });
    expect(draft).toMatchObject({ status: 'draft', version: 1, total: 48 });
    await expectError(
      call(saveJuryScore, juror1, { entryId: s.agri, marks: { [s.innovation]: 8 }, submit: true }),
      'failed-precondition',
      /Market/,
    );
    const done = await call(saveJuryScore, juror1, {
      entryId: s.agri,
      marks: { [s.innovation]: 8, [s.market]: 4 },
      submit: true,
      expectedVersion: 1,
    });
    expect(done).toMatchObject({ status: 'submitted', version: 2, total: 80 });
    expect(await auditEntries('jury.score_submitted', done.scoreId)).toHaveLength(1);
    await expectError(
      call(saveJuryScore, juror1, { entryId: s.agri, marks: { [s.innovation]: 9, [s.market]: 4 } }),
      'failed-precondition',
      /already submitted/,
    );
  });

  it('rejects marks over the maximum, for unknown criteria, or from a stale device', async () => {
    const s = await openRound();
    await expectError(
      call(saveJuryScore, juror1, { entryId: s.agri, marks: { [s.market]: 6 } }),
      'invalid-argument',
      /out of 5/,
    );
    await expectError(
      call(saveJuryScore, juror1, { entryId: s.agri, marks: { [uid('nope')]: 1 } }),
      'invalid-argument',
      /not in this round/,
    );
    await call(saveJuryScore, juror1, { entryId: s.agri, marks: {} });
    await call(saveJuryScore, juror1, { entryId: s.agri, marks: {} });
    await expectError(
      call(saveJuryScore, juror1, { entryId: s.agri, marks: {}, expectedVersion: 1 }),
      'failed-precondition',
      /another device/,
    );
  });

  it('is limited to jurors on the panel of an open round', async () => {
    const s = await setUpRound();
    await expectError(call(saveJuryScore, juror1, { entryId: s.agri, marks: {} }), 'failed-precondition', /not open/);
    await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'open' });
    await expectError(call(saveJuryScore, outsideJuror, { entryId: s.agri, marks: {} }), 'permission-denied', /panel/);
    await expectError(call(saveJuryScore, admin, { entryId: s.agri, marks: {} }), 'permission-denied');
    await expectError(call(saveJuryScore, suspendedJuror, { entryId: s.agri, marks: {} }), 'permission-denied');
    await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'closed' });
    await expectError(call(saveJuryScore, juror1, { entryId: s.agri, marks: {} }), 'failed-precondition', /closed/);
  });

  it('records a conflict of interest, and a Super Admin can reopen it', async () => {
    const s = await openRound();
    const { scoreId } = await call(declareJuryConflict, juror2, { entryId: s.blue, reason: 'Former colleague' });
    expect(await row('jury_scores', { id: scoreId })).toMatchObject({
      status: 'conflict',
      conflictReason: 'Former colleague',
    });
    await expectError(call(saveJuryScore, juror2, { entryId: s.blue, marks: {} }), 'failed-precondition', /conflict/);
    await expectError(call(reopenJuryScore, juror2, { scoreId, reason: 'mistake' }), 'permission-denied');
    await expect(call(reopenJuryScore, admin, { scoreId, reason: 'Declared by mistake' })).resolves.toEqual({
      status: 'draft',
      changed: true,
    });
    const [n] = await outbox('jury_score_reopened');
    expect(n?.recipientUids).toEqual([juror2.uid]);
    await expect(call(saveJuryScore, juror2, { entryId: s.blue, marks: { [s.market]: 3 } })).resolves.toMatchObject({
      status: 'draft',
    });
  });

  it('exports the leaderboard with each juror’s total', async () => {
    const s = await openRound();
    await call(saveJuryScore, juror1, { entryId: s.agri, marks: { [s.innovation]: 10, [s.market]: 5 }, submit: true });
    await call(saveJuryScore, juror2, { entryId: s.agri, marks: { [s.innovation]: 5, [s.market]: 5 }, submit: true });
    await call(saveJuryScore, juror1, { entryId: s.blue, marks: { [s.innovation]: 10, [s.market]: 0 }, submit: true });
    await call(declareJuryConflict, juror2, { entryId: s.blue, reason: 'Investor in the company' });
    await expectError(call(exportJuryResults, juror1, { roundId: s.roundId }), 'permission-denied');
    const res = await call(exportJuryResults, admin, { roundId: s.roundId });
    const lines = res.csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[0]).toContain('Juror: Dr Mehta');
    expect(lines[1]).toMatch(/^1,AgriSense,,Agritech,85,2,0,0,70,100,75,100,100,70$/);
    expect(lines[2]).toMatch(/^2,BlueLoop,.*,60,1,1,0,60,60,100,0,60,Conflict declared$/);
    expect(res.fileName).toMatch(/^isf-jury-pitch-round-1-/);
    expect(await row('export_jobs', { id: res.jobId })).toMatchObject({ type: 'jury_results', rowCount: 2 });
  });
});

describe('row-level security', () => {
  it('shows a juror only rounds they judge once open, and only their own scores', async () => {
    const s = await setUpRound();
    expect(await visible(juror1, 'jury_rounds')).toBe(0);
    expect(await visible(juror1, 'jury_entries')).toBe(0);
    await call(setJuryRoundStatus, admin, { roundId: s.roundId, status: 'open' });
    expect(await visible(juror1, 'jury_rounds')).toBe(1);
    expect(await visible(juror1, 'jury_criteria')).toBe(2);
    expect(await visible(juror1, 'jury_entries')).toBe(2);
    expect(await visible(outsideJuror, 'jury_rounds')).toBe(0);
    expect(await visible(lead, 'jury_entries')).toBe(0);
    expect(await visible(visitor, 'jury_rounds')).toBe(0);

    await call(saveJuryScore, juror1, { entryId: s.agri, marks: { [s.innovation]: 4 } });
    await call(saveJuryScore, juror2, { entryId: s.agri, marks: { [s.innovation]: 9 } });
    expect(await visible(juror1, 'jury_scores')).toBe(1);
    expect(await visible(juror2, 'jury_scores')).toBe(1);
    expect(await visible(admin, 'jury_scores')).toBe(2);
  });

  it('lets no client write jury tables directly', async () => {
    const s = await openRound();
    await expect(
      as(juror1, (sql) =>
        sql.query(
          `insert into public.jury_scores (round_id, entry_id, juror_id, status) values ($1, $2, $3, 'submitted')`,
          [s.roundId, s.agri, juror1.uid],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(as(admin, (sql) => sql.query(`update public.jury_rounds set status = 'closed'`))).rejects.toThrow(
      /permission denied/,
    );
  });

  it('keeps jurors out of the staff directory and staff features', async () => {
    expect(await row('staff_directory', { userId: juror1.uid })).toMatchObject({ listed: false });
    expect(await visible(juror1, 'tasks')).toBe(0);
  });
});

describe('jurors are not event staff', () => {
  it('turns a juror’s incident into an ordinary help request for the helpdesk', async () => {
    const res = await call(createAssistanceRequest, juror1, {
      operationId: opId('j'),
      kind: 'incident',
      priority: 'urgent',
      teamId: 'food',
      description: 'Projector in hall B is not working',
    });
    expect(await row('assistance_requests', { id: res.requestId })).toMatchObject({
      kind: 'assistance',
      teamId: 'registration',
      requesterRole: 'jury',
    });
    // An urgent incident would alert every Super Admin; a juror's request does not.
    expect(await outbox('escalation')).toHaveLength(0);
  });

  it('cannot be given team tasks, even with team ids left from a former role', async () => {
    const former: TestUser = { uid: uid('jury-5'), role: 'jury', scope: { memberTeamIds: ['food'] } };
    await createUser(former);
    await expectError(
      call(createTask, admin, {
        operationId: opId('t'),
        teamId: 'food',
        title: 'Set up stage',
        assigneeIds: [former.uid],
      }),
      'failed-precondition',
      /not an active member/,
    );
  });
});
