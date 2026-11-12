import { describe, expect, it } from 'vitest';
import { computeJuryResults, juryTotal, juryWeightsComplete, missingMarks, type JuryScoreLike } from './jury';
import { can, canManageJury, isJuror, isStaff, type Actor } from './permissions';
import { saveJuryScoreInput, upsertJuryCriterionInput } from './schemas';

const criteria = [
  { id: 'innovation', name: 'Innovation', maxScore: 10, weight: 40 },
  { id: 'market', name: 'Market', maxScore: 10, weight: 35 },
  { id: 'team', name: 'Team', maxScore: 5, weight: 25 },
];

const score = (
  id: string,
  entryId: string,
  jurorId: string,
  marks: Record<string, number>,
  status: JuryScoreLike['status'] = 'submitted',
): JuryScoreLike => ({ id, entryId, jurorId, marks, status });

describe('jury totals', () => {
  it('weights each mark by its criterion, out of 100', () => {
    expect(juryTotal(criteria, { innovation: 10, market: 10, team: 5 })).toBe(100);
    expect(juryTotal(criteria, { innovation: 5, market: 0, team: 5 })).toBe(45);
    expect(juryTotal(criteria, { innovation: 7, market: 6, team: 3 })).toBe(64);
  });

  it('counts unmarked criteria as zero for a running total', () => {
    expect(juryTotal(criteria, { innovation: 10 })).toBe(40);
    expect(juryTotal(criteria, {})).toBe(0);
  });

  it('ignores out-of-range marks', () => {
    expect(juryTotal(criteria, { innovation: 11, market: 10, team: 5 })).toBe(60);
  });

  it('scales to 100 while the weights do not yet add up', () => {
    const partial = [{ id: 'a', name: 'A', maxScore: 10, weight: 30 }];
    expect(juryTotal(partial, { a: 5 })).toBe(50);
    expect(juryWeightsComplete(partial)).toBe(false);
    expect(juryWeightsComplete(criteria)).toBe(true);
    expect(juryWeightsComplete([])).toBe(false);
  });

  it('lists criteria still to mark', () => {
    expect(missingMarks(criteria, { innovation: 3, market: 2.5, team: 6 }).map((c) => c.id)).toEqual([
      'market',
      'team',
    ]);
  });
});

describe('jury results', () => {
  const entries = [
    { id: 'e1', name: 'AgriSense' },
    { id: 'e2', name: 'BlueLoop' },
    { id: 'e3', name: 'Croply' },
    { id: 'e4', name: 'Dhan' },
  ];
  const full = { innovation: 10, market: 10, team: 5 };
  const half = { innovation: 5, market: 5, team: 2 }; // 20 + 17.5 + 10 = 47.5

  it('averages submitted totals and ranks them, sharing ranks on ties', () => {
    const r = computeJuryResults({
      criteria,
      entries,
      jurorIds: ['j1', 'j2'],
      scores: [
        score('s1', 'e1', 'j1', full),
        score('s2', 'e1', 'j2', half),
        score('s3', 'e2', 'j1', full),
        score('s4', 'e2', 'j2', half),
        score('s5', 'e3', 'j1', full),
        score('s6', 'e3', 'j2', full, 'draft'),
        score('s7', 'e4', 'j1', half, 'conflict'),
      ],
    });
    expect(r.entries.map((e) => [e.name, e.rank, e.average])).toEqual([
      ['Croply', 1, 100],
      ['AgriSense', 2, 73.75],
      ['BlueLoop', 2, 73.75],
      ['Dhan', null, null],
    ]);
    const agri = r.entries.find((e) => e.entryId === 'e1')!;
    expect(agri.spread).toEqual({ min: 47.5, max: 100 });
    expect(agri.criterionAverages.innovation).toBe(75);
    const croply = r.entries.find((e) => e.entryId === 'e3')!;
    expect([croply.submitted, croply.pending]).toEqual([1, 1]);
    const dhan = r.entries.find((e) => e.entryId === 'e4')!;
    expect([dhan.conflicts, dhan.pending]).toEqual([1, 1]);
    expect(r.jurors).toEqual([
      { jurorId: 'j1', submitted: 3, drafts: 0, conflicts: 1, remaining: 0 },
      { jurorId: 'j2', submitted: 2, drafts: 1, conflicts: 0, remaining: 2 },
    ]);
    expect(r.completion).toBe(6 / 8);
  });

  it('only counts current panel members', () => {
    const r = computeJuryResults({
      criteria,
      entries: entries.slice(0, 1),
      jurorIds: ['j1'],
      scores: [score('s1', 'e1', 'j1', half), score('s2', 'e1', 'removed', full)],
    });
    expect(r.entries[0]!.average).toBe(47.5);
  });
});

describe('jury permissions and inputs', () => {
  const actor = (role: Actor['role']): Actor => ({
    uid: 'u',
    role,
    caps: [],
    scope: { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: [] },
  });

  it('keeps jurors out of staff features but lets them score', () => {
    expect(isStaff('jury')).toBe(false);
    expect(isJuror(actor('jury'))).toBe(true);
    expect(canManageJury(actor('jury'))).toBe(false);
    expect(canManageJury(actor('super_admin'))).toBe(true);
    expect(can(actor('jury'), 'juryScores', 'C')).toBe(true);
    expect(can(actor('lead'), 'juryScores', 'R')).toBe(false);
    expect(can(actor('jury'), 'taskProgress', 'R')).toBe(false);
    expect(can(actor('jury'), 'schedulePublication', 'R')).toBe(true);
  });

  it('accepts whole-number marks only', () => {
    expect(saveJuryScoreInput.safeParse({ entryId: 'e1', marks: { c1: 7 } }).success).toBe(true);
    expect(saveJuryScoreInput.safeParse({ entryId: 'e1', marks: { c1: 7.5 } }).success).toBe(false);
    expect(saveJuryScoreInput.safeParse({ entryId: 'e1', marks: { c1: -1 } }).success).toBe(false);
  });

  it('bounds criterion weight and maximum mark', () => {
    const base = { roundId: 'r1', name: 'Innovation', weight: 40 };
    expect(upsertJuryCriterionInput.parse(base).maxScore).toBe(10);
    expect(upsertJuryCriterionInput.safeParse({ ...base, weight: 0 }).success).toBe(false);
    expect(upsertJuryCriterionInput.safeParse({ ...base, maxScore: 101 }).success).toBe(false);
  });
});
