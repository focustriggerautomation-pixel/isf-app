import {
  canManageJury,
  declareJuryConflictInput,
  FUNCTION_NAMES,
  isJuror,
  juryTotal,
  missingMarks,
  reopenJuryScoreInput,
  saveJuryScoreInput,
  type Actor,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one, type Sql } from '../core/db';
import { failedPrecondition, invalidArgument, notFound, permissionDenied } from '../core/errors';
import { enqueueNotification } from '../core/notify';
import { lockRound, readCriteria, readEntryRound, type RoundRow, type ScoreRow } from './common';

/** The caller may score in this round right now; returns the round (share-locked) and their existing score. */
async function jurorContext(
  tx: Sql,
  actor: Actor,
  entryId: string,
): Promise<{ round: RoundRow; score: ScoreRow | null }> {
  if (!isJuror(actor)) throw permissionDenied('Only jury members can score startups.');
  const { roundId } = await readEntryRound(tx, entryId);
  const round = await lockRound(tx, roundId, 'share');
  if (!round.juror_ids.includes(actor.uid)) throw permissionDenied('You are not on the jury panel for this round.');
  if (round.status !== 'open') {
    throw failedPrecondition(
      round.status === 'closed' ? 'Scoring has closed for this round.' : 'This round is not open for scoring yet.',
    );
  }
  const score = await one<ScoreRow>(
    tx,
    `select id, round_id, entry_id, juror_id, marks, status, version from public.jury_scores
     where entry_id = $1::uuid and juror_id = $2::uuid for update`,
    [entryId, actor.uid],
  );
  if (score?.status === 'submitted') {
    throw failedPrecondition(
      'You have already submitted this evaluation. Ask the organisers to reopen it to change it.',
    );
  }
  if (score?.status === 'conflict') {
    throw failedPrecondition('You declared a conflict of interest for this startup. Ask the organisers to reopen it.');
  }
  return { round, score };
}

/**
 * Save a juror's marks for one startup as a draft, or submit them. Every
 * mark must belong to one of the round's criteria and be a whole number up
 * to its maximum; submitting needs every criterion marked. A submitted
 * evaluation is final until a Super Admin reopens it.
 */
export const saveJuryScore = callable(FUNCTION_NAMES.saveJuryScore, saveJuryScoreInput, async ({ actor, data }) => {
  return db().transaction(async (tx) => {
    const { round, score } = await jurorContext(tx, actor, data.entryId);
    if (data.expectedVersion !== undefined && score && score.version !== data.expectedVersion) {
      throw failedPrecondition('This evaluation was changed on another device. Reload it and try again.');
    }
    const criteria = await readCriteria(tx, round.id);
    const byId = new Map(criteria.map((c) => [c.id, c]));
    for (const [criterionId, mark] of Object.entries(data.marks)) {
      const criterion = byId.get(criterionId.toLowerCase());
      if (!criterion) throw invalidArgument('A mark was given for a criterion that is not in this round.', 'marks');
      if (mark > criterion.maxScore) {
        throw invalidArgument(`${criterion.name} is marked out of ${criterion.maxScore}.`, 'marks');
      }
    }
    const marks = Object.fromEntries(Object.entries(data.marks).map(([k, v]) => [k.toLowerCase(), v]));
    if (data.submit) {
      const missing = missingMarks(criteria, marks);
      if (missing.length) {
        throw failedPrecondition(`Mark every criterion before submitting: ${missing.map((c) => c.name).join(', ')}.`);
      }
    }
    const status = data.submit ? 'submitted' : 'draft';
    const row = await one<{ id: string; version: number }>(
      tx,
      `insert into public.jury_scores (round_id, entry_id, juror_id, marks, comment, status, submitted_at)
       values ($1::uuid, $2::uuid, $3::uuid, $4::jsonb, $5, $6, case when $6 = 'submitted' then now() end)
       on conflict (entry_id, juror_id) do update set
         marks = excluded.marks, comment = excluded.comment, status = excluded.status,
         submitted_at = excluded.submitted_at, updated_at = now(), version = public.jury_scores.version + 1
       returning id, version`,
      [round.id, data.entryId, actor.uid, JSON.stringify(marks), data.comment, status],
    );
    const total = juryTotal(criteria, marks);
    if (data.submit) {
      await auditInTransaction(tx, {
        actor,
        action: 'jury.score_submitted',
        entityType: 'jury_score',
        entityId: row!.id,
        details: { roundId: round.id, entryId: data.entryId, total },
      });
    }
    return { scoreId: row!.id, status, version: row!.version, total };
  });
});

/** A juror steps aside from scoring a startup they have a connection with. */
export const declareJuryConflict = callable(
  FUNCTION_NAMES.declareJuryConflict,
  declareJuryConflictInput,
  async ({ actor, data }) => {
    return db().transaction(async (tx) => {
      const { round } = await jurorContext(tx, actor, data.entryId);
      const row = await one<{ id: string }>(
        tx,
        `insert into public.jury_scores (round_id, entry_id, juror_id, marks, status, conflict_reason)
         values ($1::uuid, $2::uuid, $3::uuid, '{}'::jsonb, 'conflict', $4)
         on conflict (entry_id, juror_id) do update set
           marks = '{}'::jsonb, status = 'conflict', conflict_reason = excluded.conflict_reason,
           submitted_at = null, updated_at = now(), version = public.jury_scores.version + 1
         returning id`,
        [round.id, data.entryId, actor.uid, data.reason],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'jury.conflict_declared',
        entityType: 'jury_score',
        entityId: row!.id,
        details: { roundId: round.id, entryId: data.entryId, reason: data.reason },
      });
      return { scoreId: row!.id, status: 'conflict' as const };
    });
  },
);

/** Super Admin hands a submitted evaluation (or a declared conflict) back to the juror as a draft. */
export const reopenJuryScore = callable(
  FUNCTION_NAMES.reopenJuryScore,
  reopenJuryScoreInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied('Only Super Admin can reopen an evaluation.');
    return db().transaction(async (tx) => {
      const score = isUuid(data.scoreId)
        ? await one<ScoreRow>(
            tx,
            `select id, round_id, entry_id, juror_id, marks, status, version from public.jury_scores where id = $1::uuid`,
            [data.scoreId],
          )
        : null;
      if (!score) throw notFound('Evaluation not found.');
      const round = await lockRound(tx, score.round_id);
      if (round.status !== 'open')
        throw failedPrecondition('Reopen the round first: evaluations change only while it is open.');
      if (score.status === 'draft') return { status: 'draft' as const, changed: false };
      await tx.query(
        `update public.jury_scores set status = 'draft', conflict_reason = null, submitted_at = null,
         updated_at = now(), version = version + 1 where id = $1::uuid`,
        [score.id],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'jury.score_reopened',
        entityType: 'jury_score',
        entityId: score.id,
        details: { roundId: round.id, entryId: score.entry_id, from: score.status, reason: data.reason },
      });
      await enqueueNotification(tx, {
        recipientUids: [score.juror_id],
        type: 'jury_score_reopened',
        entityType: 'jury_round',
        entityId: round.id,
      });
      return { status: 'draft' as const, changed: true };
    });
  },
);
