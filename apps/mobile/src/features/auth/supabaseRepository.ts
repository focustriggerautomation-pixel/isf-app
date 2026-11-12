/**
 * Supabase Auth implementation of the auth repository. Identity comes from
 * Supabase Auth; role, capabilities and team scope come from the caller's own
 * `profiles` row, watched live — so a role change by a Super Admin applies
 * immediately and a suspension signs the user out (there is no token claim to
 * go stale).
 */
import type { User } from '@supabase/supabase-js';
import {
  CAPABILITIES,
  EMPTY_SCOPE,
  ROLES,
  type Capability,
  type Role,
  type UserPreferences,
  type UserScope,
} from '@isf/shared';
import { toAppError } from '@/lib/errors';
import { cacheKey, readCache, writeCache } from '@/lib/offline';
import { getSupabase, watchTable } from '@/lib/supabase';
import { breachedPasswordError, isBreachedPassword } from './passwordCheck';
import type { AuthRepository, AuthSession } from './types';

const asRole = (v: unknown): Role => ((ROLES as readonly unknown[]).includes(v) ? (v as Role) : 'visitor');
const asCaps = (v: unknown): Capability[] =>
  Array.isArray(v) ? v.filter((c): c is Capability => (CAPABILITIES as readonly unknown[]).includes(c)) : [];
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** The profile fields the session needs (cached for offline start-up). */
interface ProfileView {
  displayName: string;
  phone: string | null;
  role: Role;
  caps: Capability[];
  suspended: boolean;
  scope: UserScope;
  preferences: UserPreferences;
}

function mapProfile(row: Record<string, unknown>): ProfileView {
  return {
    displayName: String(row.display_name ?? ''),
    phone: typeof row.phone === 'string' ? row.phone : null,
    role: asRole(row.role),
    caps: asCaps(row.caps),
    suspended: row.account_status === 'suspended',
    scope: {
      memberTeamIds: list(row.member_team_ids),
      leadTeamIds: list(row.lead_team_ids),
      facultyTeamIds: list(row.faculty_team_ids),
    },
    preferences: {
      notifications: row.pref_notifications !== false,
      shareContactWithVisitors: row.pref_share_contact === true,
    },
  };
}

/** Least-privileged view used only until the profile is readable. */
const VISITOR_VIEW: ProfileView = {
  displayName: '',
  phone: null,
  role: 'visitor',
  caps: [],
  suspended: false,
  scope: EMPTY_SCOPE,
  preferences: { notifications: true, shareContactWithVisitors: false },
};

function toSession(user: User, profile: ProfileView): AuthSession {
  const metaName = typeof user.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '';
  return {
    uid: user.id,
    email: user.email ?? '',
    emailVerified: !!user.email_confirmed_at,
    displayName: profile.displayName || metaName || user.email?.split('@')[0] || 'User',
    role: profile.role,
    caps: profile.caps,
    phone: profile.phone,
    scope: profile.scope,
    preferences: profile.preferences,
  };
}

const wrap = async <T>(op: () => Promise<T>): Promise<T> => {
  try {
    return await op();
  } catch (error) {
    throw toAppError(error);
  }
};

/** supabase-js returns errors instead of throwing; throw them for `wrap`. */
const check = <T extends { error: unknown }>(result: T): T => {
  if (result.error) throw result.error;
  return result;
};

export function createSupabaseAuthRepository(): AuthRepository {
  let reloadProfile: (() => void) | null = null;

  return {
    onSessionChanged(listener) {
      const supabase = getSupabase();
      let user: User | null = null;
      let profile: ProfileView | null = null;
      let stopProfile: (() => void) | null = null;

      const emit = () => {
        if (!user) listener(null);
        else if (profile) listener(toSession(user, profile));
      };

      const watchProfile = (current: User) => {
        const uid = current.id;
        const key = cacheKey(uid, 'profile');
        let confirmed = false;
        // Offline start-up: use the last confirmed profile until the server answers.
        void readCache<ProfileView>(key).then((entry) => {
          if (!confirmed && entry && user?.id === uid) {
            profile = entry.data;
            emit();
          }
        });
        const start = () =>
          watchTable(
            [{ table: 'profiles', filter: `id=eq.${uid}` }],
            async () => {
              const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
              if (error) throw error;
              return data ? mapProfile(data) : VISITOR_VIEW;
            },
            ({ data }) => {
              if (user?.id !== uid) return;
              confirmed = true;
              if (data.suspended) {
                void supabase.auth.signOut();
                return;
              }
              profile = data;
              void writeCache(key, data);
              emit();
            },
            () => {
              // Unreachable (offline): keep the cached profile, or fall back to least privilege.
              if (user?.id === uid && !profile) {
                profile = VISITOR_VIEW;
                emit();
              }
            },
          );
        let stop = start();
        reloadProfile = () => {
          stop();
          stop = start();
        };
        return () => stop();
      };

      const handle = (next: User | null) => {
        const switched = next?.id !== user?.id;
        user = next;
        if (switched) {
          stopProfile?.();
          stopProfile = null;
          profile = null;
          reloadProfile = null;
          if (next) stopProfile = watchProfile(next);
        }
        emit();
      };

      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        // Supabase advises against awaiting other Supabase calls inside this callback.
        setTimeout(() => handle(session?.user ?? null), 0);
      });
      return () => {
        data.subscription.unsubscribe();
        stopProfile?.();
      };
    },

    signIn: (email, password) =>
      wrap(async () => {
        check(await getSupabase().auth.signInWithPassword({ email: email.trim(), password }));
      }),

    register: ({ displayName, email, password }) =>
      wrap(async () => {
        if (await isBreachedPassword(password)) throw breachedPasswordError();
        const { data } = check(
          await getSupabase().auth.signUp({
            email: email.trim(),
            password,
            // Read by the sign-up trigger for the visitor profile; never a role.
            options: { data: { display_name: displayName } },
          }),
        );
        return { confirmationRequired: !data.session };
      }),

    confirmEmail: (email, code) =>
      wrap(async () => {
        check(await getSupabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' }));
      }),

    resendConfirmation: (email) =>
      wrap(async () => {
        check(await getSupabase().auth.resend({ type: 'signup', email: email.trim() }));
      }),

    sendPasswordReset: (email) =>
      wrap(async () => {
        check(await getSupabase().auth.resetPasswordForEmail(email.trim()));
      }),

    completePasswordReset: (email, code, newPassword) =>
      wrap(async () => {
        if (await isBreachedPassword(newPassword)) throw breachedPasswordError();
        const supabase = getSupabase();
        check(await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' }));
        check(await supabase.auth.updateUser({ password: newPassword }));
      }),

    refreshSession: () =>
      wrap(async () => {
        check(await getSupabase().auth.refreshSession());
        reloadProfile?.();
      }),

    signOut: () =>
      wrap(async () => {
        check(await getSupabase().auth.signOut());
      }),
  };
}
