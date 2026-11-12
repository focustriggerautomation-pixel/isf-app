import {
  changeRegistrationStatusInput,
  checkRegistrationTransition,
  FUNCTION_NAMES,
  type ChangeRegistrationStatusResponse,
  type CheckInStatus,
  type RegistrationActor,
  type RegistrationStatus,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { failedPrecondition, fromRejection, notFound } from '../core/errors';
import { enqueueNotification } from '../core/notify';
import { recordStatusHistory } from './history';
import { hasPass, issuePass } from './pass';
import type { RegistrationRow } from './rows';

/**
 * Registration status changes (§8.1) through the shared state machine. Super
 * Admin reviews; the owner may only cancel. Approval issues the QR pass but
 * never checks anyone in (§8.2).
 */
export const changeRegistrationStatus = callable(
  FUNCTION_NAMES.changeRegistrationStatus,
  changeRegistrationStatusInput,
  async ({ actor, data }) => {
    if (!isUuid(data.registrationId)) throw notFound('Registration not found.');
    return db().transaction(async (tx) => {
      const reg = await one<RegistrationRow>(tx, `select * from public.registrations where id = $1::uuid for update`, [
        data.registrationId,
      ]);
      if (!reg) throw notFound('Registration not found.');
      const actorKind: RegistrationActor | null =
        actor.role === 'super_admin' ? 'super_admin' : reg.owner_uid === actor.uid ? 'owner' : null;
      if (!actorKind) throw notFound('Registration not found.');
      if (data.expectedVersion !== undefined && data.expectedVersion !== reg.version) {
        throw failedPrecondition(
          'This registration changed since you opened it. Refresh and try again.',
          'version_conflict',
        );
      }
      const from = reg.status as RegistrationStatus;
      const check = checkRegistrationTransition({
        from,
        to: data.toStatus,
        actor: actorKind,
        reason: data.reason,
        checkInStatus: reg.check_in_status as CheckInStatus,
      });
      if (!check.ok) throw fromRejection(check);

      const version = reg.version + 1;
      await tx.query(
        `update public.registrations set status = $2, status_source = 'app', status_reason = $3,
           status_updated_at = now(), status_updated_by = $4, version = $5, updated_at = now()
         where id = $1::uuid`,
        [reg.id, data.toStatus, data.reason ?? null, actor.uid, version],
      );
      await recordStatusHistory(tx, reg.id, {
        from,
        to: data.toStatus,
        actorUid: actor.uid,
        actorRole: actor.role,
        reason: data.reason ?? null,
      });
      const passIssued = data.toStatus === 'approved' && !(await hasPass(tx, reg.id));
      if (passIssued) await issuePass(tx, reg.id);
      await auditInTransaction(tx, {
        actor,
        action: 'registration.status_changed',
        entityType: 'registration',
        entityId: reg.id,
        details: { from, to: data.toStatus, reason: data.reason ?? null },
      });
      if (actorKind !== 'owner') {
        await enqueueNotification(tx, {
          recipientUids: [reg.owner_uid],
          type: 'registration_status',
          entityType: 'registration',
          entityId: reg.id,
        });
      }
      return {
        registrationId: reg.id,
        status: data.toStatus,
        version,
        passIssued,
      } satisfies ChangeRegistrationStatusResponse;
    });
  },
);
