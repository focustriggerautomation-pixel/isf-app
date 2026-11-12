/**
 * Jury scoring maths, shared by the app (live totals while marking, the
 * results screen) and the backend (validation and CSV export).
 *
 * A juror gives each criterion a whole-number mark from 0 to its maximum.
 * The juror's total for an entry is out of 100:
 *   total = Σ (mark ÷ max mark) × weight %
 * An entry's result is the average of its submitted totals; drafts and
 * declared conflicts do not count.
 */
import { JURY_WEIGHT_TOTAL, type JuryScoreStatus } from './constants';

export interface JuryCriterionLike {
  id: string;
  name: string;
  maxScore: number;
  weight: number;
}

export interface JuryScoreLike {
  id: string;
  entryId: string;
  jurorId: string;
  marks: Readonly<Record<string, number>>;
  status: JuryScoreStatus;
}

export interface JuryEntryLike {
  id: string;
  name: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Sum of criterion weights; a round can open only when this is exactly 100. */
export const juryWeightTotal = (criteria: readonly Pick<JuryCriterionLike, 'weight'>[]): number =>
  criteria.reduce((sum, c) => sum + c.weight, 0);

export const juryWeightsComplete = (criteria: readonly Pick<JuryCriterionLike, 'weight'>[]): boolean =>
  criteria.length > 0 && juryWeightTotal(criteria) === JURY_WEIGHT_TOTAL;

/** Criteria without a valid mark in `marks` (missing, fractional or out of range). */
export function missingMarks(
  criteria: readonly JuryCriterionLike[],
  marks: Readonly<Record<string, number>>,
): JuryCriterionLike[] {
  return criteria.filter((c) => {
    const m = marks[c.id];
    return typeof m !== 'number' || !Number.isInteger(m) || m < 0 || m > c.maxScore;
  });
}

/**
 * Weighted total out of 100 for one set of marks. Unmarked criteria count as
 * zero, so a draft shows its running total while the juror is still marking.
 */
export function juryTotal(criteria: readonly JuryCriterionLike[], marks: Readonly<Record<string, number>>): number {
  const weights = juryWeightTotal(criteria);
  if (weights === 0) return 0;
  const raw = criteria.reduce((sum, c) => {
    const m = marks[c.id];
    const valid = typeof m === 'number' && m >= 0 && m <= c.maxScore;
    return sum + (valid ? (m / c.maxScore) * c.weight : 0);
  }, 0);
  // Scaled to 100 even while the weights are still being set up.
  return round2((raw * JURY_WEIGHT_TOTAL) / weights);
}

export interface JuryEntryResult {
  entryId: string;
  name: string;
  /** 1 = best; equal averages share a rank (1, 1, 3). Null until at least one submission. */
  rank: number | null;
  /** Average of submitted totals, out of 100; null when nobody has submitted. */
  average: number | null;
  submitted: number;
  conflicts: number;
  /** Panel members who have neither submitted nor declared a conflict. */
  pending: number;
  /** Average mark per criterion as a percentage of its maximum (submitted scores only). */
  criterionAverages: Record<string, number | null>;
  /** Lowest and highest submitted totals, to spot disagreement between jurors. */
  spread: { min: number; max: number } | null;
}

export interface JurorProgress {
  jurorId: string;
  submitted: number;
  drafts: number;
  conflicts: number;
  remaining: number;
}

export interface JuryResults {
  entries: JuryEntryResult[];
  jurors: JurorProgress[];
  /** Submitted or conflict evaluations ÷ (entries × panel size). 0–1. */
  completion: number;
}

/**
 * Leaderboard and progress for a round. Only scores from current panel
 * members count, so removing a juror from the panel removes their marks from
 * the results without deleting them.
 */
export function computeJuryResults(input: {
  criteria: readonly JuryCriterionLike[];
  entries: readonly JuryEntryLike[];
  scores: readonly JuryScoreLike[];
  jurorIds: readonly string[];
}): JuryResults {
  const { criteria, entries, jurorIds } = input;
  const panel = new Set(jurorIds);
  const scores = input.scores.filter((s) => panel.has(s.jurorId));

  const results: JuryEntryResult[] = entries.map((entry) => {
    const mine = scores.filter((s) => s.entryId === entry.id);
    const submitted = mine.filter((s) => s.status === 'submitted');
    const conflicts = mine.filter((s) => s.status === 'conflict').length;
    const totals = submitted.map((s) => juryTotal(criteria, s.marks));
    const criterionAverages: Record<string, number | null> = {};
    for (const c of criteria) {
      const marks = submitted.map((s) => s.marks[c.id]).filter((m): m is number => typeof m === 'number');
      criterionAverages[c.id] = marks.length
        ? round2((marks.reduce((a, b) => a + b, 0) / marks.length / c.maxScore) * 100)
        : null;
    }
    return {
      entryId: entry.id,
      name: entry.name,
      rank: null,
      average: totals.length ? round2(totals.reduce((a, b) => a + b, 0) / totals.length) : null,
      submitted: submitted.length,
      conflicts,
      pending: Math.max(0, panel.size - submitted.length - conflicts),
      criterionAverages,
      spread: totals.length ? { min: Math.min(...totals), max: Math.max(...totals) } : null,
    };
  });

  // Best average first; unscored entries last, alphabetically.
  results.sort((a, b) => {
    if (a.average === null || b.average === null) {
      if (a.average === b.average) return a.name.localeCompare(b.name);
      return a.average === null ? 1 : -1;
    }
    return b.average - a.average || a.name.localeCompare(b.name);
  });
  results.forEach((r, i) => {
    if (r.average === null) return;
    const prev = results[i - 1];
    r.rank = prev && prev.average === r.average ? prev.rank : i + 1;
  });

  const jurors: JurorProgress[] = jurorIds.map((jurorId) => {
    const mine = scores.filter((s) => s.jurorId === jurorId);
    const submitted = mine.filter((s) => s.status === 'submitted').length;
    const conflicts = mine.filter((s) => s.status === 'conflict').length;
    const drafts = mine.filter((s) => s.status === 'draft').length;
    return { jurorId, submitted, drafts, conflicts, remaining: Math.max(0, entries.length - submitted - conflicts) };
  });

  const expected = entries.length * panel.size;
  const done = scores.filter((s) => s.status !== 'draft' && entries.some((e) => e.id === s.entryId)).length;
  return { entries: results, jurors, completion: expected ? Math.min(1, done / expected) : 0 };
}
