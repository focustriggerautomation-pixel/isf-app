import { FUNCTION_NAMES, updateMyProfileInput } from '@isf/shared';
import { callable } from '../core/callable';
import { failedPrecondition } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { readProfile } from '../core/profiles';

/** Update the caller's own editable profile fields (§4 "Own profile R/U"). Queueable offline. */
export const updateMyProfile = callable(
  FUNCTION_NAMES.updateMyProfile,
  updateMyProfileInput,
  async ({ actor, data }) => {
    await runOnce(actor.uid, FUNCTION_NAMES.updateMyProfile, data.operationId, async (tx) => {
      const profile = await readProfile(tx, actor.uid, true);
      if (!profile) throw failedPrecondition('Your profile is still being set up. Try again in a moment.');
      const preferences = { ...profile.preferences, ...(data.preferences ?? {}) };
      await tx.query(
        `update public.profiles set display_name = $2, phone = $3, pref_notifications = $4, pref_share_contact = $5,
         updated_at = now() where id = $1::uuid`,
        [
          actor.uid,
          data.displayName ?? profile.displayName,
          data.phone === undefined ? profile.phone : data.phone,
          preferences.notifications,
          preferences.shareContactWithVisitors,
        ],
      );
      return { ok: true as const };
    });
    return { ok: true as const };
  },
);
