import { canManageRoles, FUNCTION_NAMES, setAccountStatusInput } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { authAdmin } from '../core/authAdmin';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { enqueueNotification, readSuperAdmins } from '../core/notify';
import { readProfile } from '../core/profiles';

/** Activate or suspend an account (§10.2). Suspension takes effect immediately in RLS and the functions. */
export const setAccountStatus = callable(
  FUNCTION_NAMES.setAccountStatus,
  setAccountStatusInput,
  async ({ actor, data }) => {
    if (!canManageRoles(actor)) throw permissionDenied('Only Super Admin can change account status.');
    if (data.uid === actor.uid) throw failedPrecondition('You cannot suspend your own account.');

    const changed = await db().transaction(async (tx) => {
      const profile = await readProfile(tx, data.uid, true);
      if (!profile) throw notFound('User not found.');
      if (profile.accountStatus === data.status) return false;
      const admins = await readSuperAdmins(tx, actor.uid);
      await tx.query(`update public.profiles set account_status = $2, updated_at = now() where id = $1::uuid`, [
        data.uid,
        data.status,
      ]);
      await auditInTransaction(tx, {
        actor,
        action: data.status === 'suspended' ? 'user.suspended' : 'user.reactivated',
        entityType: 'user',
        entityId: data.uid,
        details: { reason: data.reason },
      });
      await enqueueNotification(tx, {
        recipientUids: data.status === 'active' ? [data.uid, ...admins] : admins,
        type: 'security_change',
        entityType: 'user',
        entityId: data.uid,
      });
      return true;
    });

    // Also block sign-in at the Auth level (existing sessions are already refused by RLS).
    if (changed) await authAdmin().setBanned(data.uid, data.status === 'suspended');
    return { ok: true as const };
  },
);
