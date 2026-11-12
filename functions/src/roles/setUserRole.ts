import { canManageRoles, FUNCTION_NAMES, setUserRoleInput, type SetUserRoleResponse } from '@isf/shared';
import { auditInTransaction, auditNow } from '../core/audit';
import { authAdmin } from '../core/authAdmin';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { enqueueNotification, readSuperAdmins } from '../core/notify';
import { readProfile } from '../core/profiles';

/**
 * Grant or revoke a role (§10.2). Super Admin only. The role lives on the
 * profile, which RLS and every function read live, so the change applies on
 * the person's next request.
 */
export const setUserRole = callable(FUNCTION_NAMES.setUserRole, setUserRoleInput, async ({ actor, data }) => {
  if (!canManageRoles(actor)) {
    await auditNow({ actor, action: 'user.role_change', entityType: 'user', entityId: data.uid, result: 'denied' });
    throw permissionDenied('Only Super Admin can change roles.');
  }
  if (data.uid === actor.uid) {
    throw failedPrecondition('You cannot change your own role. Ask another Super Admin.');
  }
  if (!(await authAdmin().getUserById(data.uid))) throw notFound('User not found.');

  await db().transaction(async (tx) => {
    const current = await readProfile(tx, data.uid, true);
    if (!current) throw notFound('User not found.');
    const admins = await readSuperAdmins(tx, actor.uid);
    await tx.query(`update public.profiles set role = $2, caps = $3::text[], updated_at = now() where id = $1::uuid`, [
      data.uid,
      data.role,
      data.caps,
    ]);
    await auditInTransaction(tx, {
      actor,
      action: 'user.role_change',
      entityType: 'user',
      entityId: data.uid,
      details: { fromRole: current.role, toRole: data.role, caps: data.caps.join(','), reason: data.reason },
    });
    // The person and the other Super Admins learn of security-sensitive changes (§11.4).
    await enqueueNotification(tx, {
      recipientUids: [data.uid, ...admins],
      type: 'security_change',
      entityType: 'user',
      entityId: data.uid,
    });
  });
  return { uid: data.uid, role: data.role } satisfies SetUserRoleResponse;
});
