import {
  checkRegistrationTransition,
  FUNCTION_NAMES,
  updateMyRegistrationInput,
  type CheckInStatus,
  type RegistrationStatus,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { failedPrecondition, fromRejection, notFound } from '../core/errors';
import { recordStatusHistory } from './history';
import type { RegistrationRow } from './rows';

/**
 * Visitors update only permitted personal fields of their own registration
 * (§4 footnote) and may submit a draft. Approval, check-in and source fields
 * are never accepted from this path.
 */
export const updateMyRegistration = callable(
  FUNCTION_NAMES.updateMyRegistration,
  updateMyRegistrationInput,
  async ({ actor, data }) => {
    if (!isUuid(data.registrationId)) throw notFound('Registration not found.');
    return db().transaction(async (tx) => {
      const reg = await one<RegistrationRow>(tx, `select * from public.registrations where id = $1::uuid for update`, [
        data.registrationId,
      ]);
      // Same answer for "missing" and "not yours" so IDs cannot be probed.
      if (!reg || reg.owner_uid !== actor.uid) throw notFound('Registration not found.');
      const status = reg.status as RegistrationStatus;
      if (status === 'cancelled' || status === 'rejected') {
        throw failedPrecondition('This registration can no longer be edited.');
      }
      let newStatus = status;
      if (data.submit && status === 'draft') {
        const check = checkRegistrationTransition({
          from: status,
          to: 'submitted',
          actor: 'owner',
          checkInStatus: reg.check_in_status as CheckInStatus,
        });
        if (!check.ok) throw fromRejection(check);
        newStatus = 'submitted';
        await recordStatusHistory(tx, reg.id, {
          from: 'draft',
          to: 'submitted',
          actorUid: actor.uid,
          actorRole: actor.role,
          reason: null,
        });
      }
      await tx.query(
        `update public.registrations set
           organisation = case when $2 then $3 else organisation end,
           status = $4,
           status_updated_at = case when $4 <> status then now() else status_updated_at end,
           status_updated_by = case when $4 <> status then $5 else status_updated_by end,
           version = version + 1, updated_at = now()
         where id = $1::uuid`,
        [reg.id, data.organisation !== undefined, data.organisation ?? null, newStatus, actor.uid],
      );
      const arrival = data.arrival
        ? JSON.stringify({
            mode: data.arrival.mode,
            expectedAt: data.arrival.expectedAt ? new Date(data.arrival.expectedAt).toISOString() : null,
            pickupRequired: data.arrival.pickupRequired,
            pickupPoint: data.arrival.pickupPoint ?? null,
            notes: data.arrival.notes ?? null,
          })
        : null;
      await tx.query(
        `insert into public.registration_contacts (registration_id, phone, arrival, accessibility_needs, accommodation_notes)
         values ($1::uuid, $3, coalesce($8::jsonb, '{}'::jsonb), $5, $7)
         on conflict (registration_id) do update set
           phone = case when $2 then $3 else registration_contacts.phone end,
           accessibility_needs = case when $4 then $5 else registration_contacts.accessibility_needs end,
           accommodation_notes = case when $6 then $7 else registration_contacts.accommodation_notes end,
           arrival = coalesce($8::jsonb, registration_contacts.arrival),
           updated_at = now()`,
        [
          reg.id,
          data.phone !== undefined,
          data.phone ?? null,
          data.accessibilityNeeds !== undefined,
          data.accessibilityNeeds ?? null,
          data.accommodationNotes !== undefined,
          data.accommodationNotes ?? null,
          arrival,
        ],
      );
      return { ok: true as const, status: newStatus };
    });
  },
);
