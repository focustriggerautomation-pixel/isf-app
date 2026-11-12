import { canManageRoles, FUNCTION_NAMES, inviteUserInput, type InviteUserResponse } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { authAdmin } from '../core/authAdmin';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { readMembership, writeMembership } from '../core/membership';
import { readProfile } from '../core/profiles';

/**
 * Create (or upgrade) an account with a role (§10.2 "create/invite accounts
 * through approved authentication"). No password is set: the invitee uses
 * "Forgot password" in the app to choose one.
 */
export const inviteUser = callable(FUNCTION_NAMES.inviteUser, inviteUserInput, async ({ actor, data }) => {
  if (!canManageRoles(actor)) throw permissionDenied('Only Super Admin can invite users.');

  let created = false;
  let user = await authAdmin().getUserByEmail(data.email);
  if (!user) {
    user = await authAdmin().createUser({ email: data.email, displayName: data.displayName });
    created = true;
  }
  if (user.id === actor.uid) throw failedPrecondition('You cannot change your own role.');
  const uid = user.id;

  await db().transaction(async (tx) => {
    // The profile row is created by the sign-up trigger together with the account.
    const existing = await readProfile(tx, uid, true);
    if (!existing) throw notFound('The new account could not be set up. Try again.');
    await tx.query(
      `update public.profiles set role = $2, caps = $3::text[], display_name = $4, updated_at = now() where id = $1::uuid`,
      [uid, data.role, data.caps, created ? data.displayName : existing.displayName || data.displayName],
    );
    for (const teamId of data.teamIds) {
      await writeMembership(tx, await readMembership(tx, teamId, uid, 'member', data.role), 'add', actor);
    }
    await auditInTransaction(tx, {
      actor,
      action: created ? 'user.invited' : 'user.role_change',
      entityType: 'user',
      entityId: uid,
      details: {
        fromRole: created ? null : existing.role,
        toRole: data.role,
        caps: data.caps.join(','),
        teams: data.teamIds.join(','),
      },
    });
  });
  return { uid, created } satisfies InviteUserResponse;
});
