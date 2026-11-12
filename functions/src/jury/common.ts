import type { JuryCriterionLike, JuryRoundStatus, JuryScoreStatus } from '@isf/shared';
import { isUuid, one, type Sql } from '../core/db';
import { failedPrecondition, notFound } from '../core/errors';

export interface RoundRow {
  id: string;
  name: string;
  status: JuryRoundStatus;
  juror_ids: string[];
}

export interface ScoreRow {
  id: string;
  round_id: string;
  entry_id: string;
  juror_id: string;
  marks: Record<string, number>;
  status: JuryScoreStatus;
  version: number;
}

/** The round, locked for the rest of the transaction (`share` for readers that must not race a status change). */
export async function lockRound(tx: Sql, roundId: string, mode: 'update' | 'share' = 'update'): Promise<RoundRow> {
  const round = isUuid(roundId)
    ? await one<RoundRow>(
        tx,
        `select id, name, status, juror_ids::text[] as juror_ids from public.jury_rounds where id = $1::uuid for ${mode}`,
        [roundId],
      )
    : null;
  if (!round) throw notFound('Evaluation round not found.');
  return round;
}

export async function readCriteria(tx: Sql, roundId: string): Promise<JuryCriterionLike[]> {
  const rows = await tx.query<{ id: string; name: string; max_score: number; weight: number }>(
    `select id, name, max_score, weight from public.jury_criteria where round_id = $1::uuid order by sort_order, created_at`,
    [roundId],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, maxScore: r.max_score, weight: r.weight }));
}

/** Entry with its round, or not-found. */
export async function readEntryRound(tx: Sql, entryId: string): Promise<{ entryId: string; roundId: string }> {
  const row = isUuid(entryId)
    ? await one<{ id: string; round_id: string }>(
        tx,
        `select id, round_id from public.jury_entries where id = $1::uuid`,
        [entryId],
      )
    : null;
  if (!row) throw notFound('Startup not found in this evaluation.');
  return { entryId: row.id, roundId: row.round_id };
}

/** Criteria and the startup list are fixed once jurors can score. */
export function requireDraft(round: RoundRow, what: string): void {
  if (round.status !== 'draft') {
    throw failedPrecondition(`${what} can only change while the round is being set up. Move it back to set-up first.`);
  }
}

export function requireNotClosed(round: RoundRow): void {
  if (round.status === 'closed') throw failedPrecondition('This round is closed. Reopen it to make changes.');
}
