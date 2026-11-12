import { evaluateReverseCheckIn, FUNCTION_NAMES, reverseCheckInInput, type CheckInStatus } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { fromRejection, notFound } from '../core/errors';

/** Authorised correction of a mistaken check-in (§8.2). Super Admin only; history kept. */
export const reverseCheckIn = callable(FUNCTION_NAMES.reverseCheckIn, reverseCheckInInput, async ({ actor, data }) => {
  if (!isUuid(data.registrationId)) throw notFound('Registration not found.');
  return db().transaction(async (tx) => {
    const reg = await one<{ id: string; check_in_status: string }>(
      tx,
      `select id, check_in_status from public.registrations where id = $1::uuid for update`,
      [data.registrationId],
    );
    if (!reg) throw notFound('Registration not found.');
    const decision = evaluateReverseCheckIn({
      checkInStatus: reg.check_in_status as CheckInStatus,
      actorRole: actor.role,
      reason: data.reason,
    });
    if (!decision.ok) throw fromRejection(decision);
    await tx.query(
      `update public.checkins set status = 'reversed', reversed_at = now(), reversed_by = $2, reversal_reason = $3,
         updated_at = now() where registration_id = $1::uuid`,
      [reg.id, actor.uid, data.reason],
    );
    await tx.query(
      `insert into public.checkin_events (registration_id, type, actor_uid, reason) values ($1::uuid, 'reversal', $2, $3)`,
      [reg.id, actor.uid, data.reason],
    );
    await tx.query(
      `update public.registrations set check_in_status = 'reversed', checked_in_at = null,
         version = version + 1, updated_at = now() where id = $1::uuid`,
      [reg.id],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'checkin.reversed',
      entityType: 'registration',
      entityId: reg.id,
      details: { reason: data.reason },
    });
    return { ok: true as const };
  });
});
