/**
 * Privacy (R-10): consent records and data requests (HDP-18 sections 4 and 5). Requests are
 * recorded and handled by Super Admin; nothing here deletes data (HQ-11 is open).
 */
import {
  createDataRequestInput,
  FUNCTION_NAMES,
  isSuperAdmin,
  PRIVACY_NOTICE_VERSION,
  setMyConsentInput,
  updateDataRequestInput,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { runOnce } from '../core/idempotency';

/** Opt in or out of business-initiated WhatsApp updates (separate from phone verification, CF-09). */
export const setMyConsent = callable(FUNCTION_NAMES.setMyConsent, setMyConsentInput, async ({ actor, data }) => {
  await db().transaction(async (tx) => {
    await tx.query(
      `insert into public.consents (user_id, purpose, granted, source, notice_version) values ($1::uuid, $2, $3, 'app_setting', $4)`,
      [actor.uid, data.purpose, data.granted, PRIVACY_NOTICE_VERSION],
    );
    await auditInTransaction(tx, {
      actor,
      action: data.granted ? 'consent.granted' : 'consent.withdrawn',
      entityType: 'consent',
      entityId: data.purpose,
      details: { source: 'app_setting' },
    });
  });
  return { purpose: data.purpose, granted: data.granted };
});

/** A request for a copy, deletion or correction of one's own data. One open request per kind. */
export const createDataRequest = callable(
  FUNCTION_NAMES.createDataRequest,
  createDataRequestInput,
  async ({ actor, data }) =>
    runOnce(actor.uid, FUNCTION_NAMES.createDataRequest, data.operationId, async (tx) => {
      const open = await one<{ id: string }>(
        tx,
        `select id from public.data_requests where user_id = $1::uuid and kind = $2 and status in ('open', 'in_progress')`,
        [actor.uid, data.kind],
      );
      if (open) return { id: open.id, existing: true };
      const created = await one<{ id: string }>(
        tx,
        `insert into public.data_requests (user_id, kind, operation_id) values ($1::uuid, $2, $3) returning id`,
        [actor.uid, data.kind, data.operationId],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'data_request.created',
        entityType: 'data_request',
        entityId: created!.id,
        details: { kind: data.kind },
      });
      return { id: created!.id, existing: false };
    }),
);

export const updateDataRequest = callable(
  FUNCTION_NAMES.updateDataRequest,
  updateDataRequestInput,
  async ({ actor, data }) => {
    if (!isSuperAdmin(actor)) throw permissionDenied('Only Super Admin handles data requests.');
    return db().transaction(async (tx) => {
      const r = await one<{ status: string }>(tx, `select status from public.data_requests where id = $1 for update`, [
        data.id,
      ]);
      if (!r) throw notFound('This request could not be found.');
      if (r.status === 'done' || r.status === 'rejected') {
        throw failedPrecondition('This request is already closed.', 'closed');
      }
      await tx.query(
        `update public.data_requests set status = $2, handled_by = $3::uuid, handled_at = now() where id = $1`,
        [data.id, data.status, actor.uid],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'data_request.updated',
        entityType: 'data_request',
        entityId: data.id,
        details: { from: r.status, to: data.status, reason: data.reason },
      });
      return { id: data.id, status: data.status };
    });
  },
);

export { deleteMyAccount } from './deleteMyAccount';
