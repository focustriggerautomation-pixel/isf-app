import type { Actor } from '@isf/shared';
import { db, isUuid } from './db';
import { permissionDenied, unauthenticated } from './errors';
import { readProfile, type ProfileRecord } from './profiles';

export interface AuthenticatedCaller {
  actor: Actor;
  /** The caller's live profile; null only for a brand-new visitor whose profile is still being created. */
  profile: ProfileRecord | null;
}

/**
 * Resolve and authorise the caller (§13.2): identity, account status, role.
 * The role is read from the live profile on every call, so a role change or
 * suspension applies immediately (there is no token to go stale).
 */
export async function requireCaller(uid: string | null): Promise<AuthenticatedCaller> {
  if (!isUuid(uid)) throw unauthenticated();
  const profile = await readProfile(db(), uid);
  if (!profile) {
    // Sign-up race: the profile trigger runs in the sign-up transaction, so
    // this is not expected; fall back to the least-privileged role.
    return {
      actor: { uid, role: 'visitor', caps: [], scope: { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: [] } },
      profile: null,
    };
  }
  if (profile.accountStatus !== 'active') {
    throw permissionDenied('This account has been suspended. Contact the event organisers.');
  }
  return { actor: { uid, role: profile.role, caps: profile.caps, scope: profile.scope }, profile };
}
