import {
  canManageJury,
  FUNCTION_NAMES,
  JURY_WEIGHT_TOTAL,
  juryWeightTotal,
  setJuryPanelInput,
  setJuryRoundStatusInput,
  upsertJuryRoundInput,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { failedPrecondition, invalidArgument, permissionDenied } from '../core/errors';
import { enqueueNotification } from '../core/notify';
import { lockRound, readCriteria, requireNotClosed } from './common';

const ADMIN_ONLY = 'Only Super Admin can manage jury evaluation.';

/** Create an evaluation round, or rename / re-describe an existing one. */
export const upsertJuryRound = callable(
  FUNCTION_NAMES.upsertJuryRound,
  upsertJuryRoundInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    return db().transaction(async (tx) => {
      let roundId = data.roundId;
      if (roundId) {
        await lockRound(tx, roundId);
        await tx.query(
          `update public.jury_rounds set name = $2, description = $3, updated_at = now(), version = version + 1
         where id = $1::uuid`,
          [roundId, data.name, data.description],
        );
      } else {
        const row = await one<{ id: string }>(
          tx,
          `insert into public.jury_rounds (name, description, created_by) values ($1, $2, $3::uuid) returning id`,
          [data.name, data.description, actor.uid],
        );
        roundId = row!.id;
      }
      await auditInTransaction(tx, {
        actor,
        action: data.roundId ? 'jury.round_updated' : 'jury.round_created',
        entityType: 'jury_round',
        entityId: roundId,
        details: { name: data.name },
      });
      return { roundId };
    });
  },
);

/**
 * Open a round for scoring, close it, or return it to set-up. Opening needs
 * criteria whose weights add up to 100 %, at least one startup and at least
 * one juror. A round goes back to set-up only while nobody has scored, since
 * criteria may then change.
 */
export const setJuryRoundStatus = callable(
  FUNCTION_NAMES.setJuryRoundStatus,
  setJuryRoundStatusInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    return db().transaction(async (tx) => {
      const round = await lockRound(tx, data.roundId);
      if (round.status === data.status) return { status: round.status, changed: false };

      if (data.status === 'open') {
        const criteria = await readCriteria(tx, round.id);
        const weights = juryWeightTotal(criteria);
        if (criteria.length === 0) throw failedPrecondition('Add at least one scoring criterion first.');
        if (weights !== JURY_WEIGHT_TOTAL) {
          throw failedPrecondition(`Criterion weights add up to ${weights}%. They must add up to 100%.`);
        }
        const entries = await one<{ n: number }>(
          tx,
          `select count(*)::int as n from public.jury_entries where round_id = $1::uuid`,
          [round.id],
        );
        if (!entries?.n) throw failedPrecondition('Add at least one startup to evaluate first.');
        if (round.juror_ids.length === 0) throw failedPrecondition('Add at least one jury member first.');
      }
      if (data.status === 'closed' && round.status !== 'open') {
        throw failedPrecondition('Only an open round can be closed.');
      }
      if (data.status === 'draft') {
        const scored = await one<{ n: number }>(
          tx,
          `select count(*)::int as n from public.jury_scores where round_id = $1::uuid`,
          [round.id],
        );
        if (scored?.n) {
          throw failedPrecondition('Jurors have already started scoring, so the criteria can no longer change.');
        }
      }

      await tx.query(
        `update public.jury_rounds set status = $2,
           opened_at = case when $2 = 'open' then coalesce(opened_at, now()) else opened_at end,
           closed_at = case when $2 = 'closed' then now() when $2 = 'open' then null else closed_at end,
           updated_at = now(), version = version + 1
         where id = $1::uuid`,
        [round.id, data.status],
      );
      await auditInTransaction(tx, {
        actor,
        action: `jury.round_${data.status === 'draft' ? 'returned_to_setup' : data.status === 'open' ? 'opened' : 'closed'}`,
        entityType: 'jury_round',
        entityId: round.id,
        details: { from: round.status, to: data.status },
      });
      if (data.status === 'open') {
        await enqueueNotification(tx, {
          recipientUids: round.juror_ids,
          type: 'jury_round_opened',
          entityType: 'jury_round',
          entityId: round.id,
        });
      }
      return { status: data.status, changed: true };
    });
  },
);

/**
 * Replace a round's jury panel. Every member must be an active account with
 * the Jury Member role. Removing a juror keeps their marks but drops them
 * from the results; adding one while the round is open notifies them.
 */
export const setJuryPanel = callable(FUNCTION_NAMES.setJuryPanel, setJuryPanelInput, async ({ actor, data }) => {
  if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
  if (data.jurorIds.some((id) => !isUuid(id))) throw invalidArgument('Unknown jury member.', 'jurorIds');
  const jurorIds = [...new Set(data.jurorIds.map((id) => id.toLowerCase()))];
  return db().transaction(async (tx) => {
    const round = await lockRound(tx, data.roundId);
    requireNotClosed(round);
    if (jurorIds.length) {
      const valid = await tx.query<{ id: string }>(
        `select id from public.profiles
         where id = any($1::uuid[]) and role = 'jury' and account_status = 'active'`,
        [jurorIds],
      );
      if (valid.length !== jurorIds.length) {
        throw failedPrecondition('Every panel member must be an active account with the Jury Member role.');
      }
    }
    await tx.query(
      `update public.jury_rounds set juror_ids = $2::uuid[], updated_at = now(), version = version + 1
       where id = $1::uuid`,
      [round.id, jurorIds],
    );
    const added = jurorIds.filter((id) => !round.juror_ids.includes(id));
    const removed = round.juror_ids.filter((id) => !jurorIds.includes(id));
    await auditInTransaction(tx, {
      actor,
      action: 'jury.panel_changed',
      entityType: 'jury_round',
      entityId: round.id,
      details: { added: added.length, removed: removed.length, size: jurorIds.length },
    });
    if (round.status === 'open') {
      await enqueueNotification(tx, {
        recipientUids: added,
        type: 'jury_assigned',
        entityType: 'jury_round',
        entityId: round.id,
      });
    }
    return { jurorIds, added: added.length, removed: removed.length };
  });
});
