import type { AuthAdmin, AuthUser } from '../core/authAdmin';
import { db, one } from '../core/db';
import { AppError } from '../core/errors';

/** The subset of the supabase-js Auth admin API used here. */
interface SupabaseAuthAdminApi {
  getUserById(uid: string): Promise<{ data: { user: SupabaseUser | null }; error: unknown }>;
  createUser(attrs: {
    email: string;
    email_confirm: boolean;
    user_metadata: Record<string, unknown>;
  }): Promise<{ data: { user: SupabaseUser | null }; error: { message?: string } | null }>;
  updateUserById(uid: string, attrs: { ban_duration: string }): Promise<{ error: { message?: string } | null }>;
  deleteUser(uid: string): Promise<{ data: { user: SupabaseUser | null }; error: { message?: string } | null }>;
}
interface SupabaseUser {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

const toAuthUser = (u: SupabaseUser): AuthUser => ({
  id: u.id,
  email: u.email ?? null,
  emailConfirmed: !!u.email_confirmed_at,
  displayName: typeof u.user_metadata?.display_name === 'string' ? u.user_metadata.display_name : null,
});

/** Production AuthAdmin over the Supabase Auth admin API (service role key, Edge Functions only). */
export function supabaseAuthAdmin(admin: SupabaseAuthAdminApi): AuthAdmin {
  return {
    async getUserById(uid) {
      const { data, error } = await admin.getUserById(uid);
      return error || !data.user ? null : toAuthUser(data.user);
    },
    async getUserByEmail(email) {
      // The admin API has no lookup by e-mail; the owner connection can read auth.users directly.
      const row = await one<{
        id: string;
        email: string;
        email_confirmed_at: Date | null;
        display_name: string | null;
      }>(
        db(),
        `select id, email, email_confirmed_at, raw_user_meta_data ->> 'display_name' as display_name
         from auth.users where lower(email) = lower($1) limit 1`,
        [email],
      );
      return row
        ? { id: row.id, email: row.email, emailConfirmed: !!row.email_confirmed_at, displayName: row.display_name }
        : null;
    },
    async createUser({ email, displayName }) {
      const { data, error } = await admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      });
      if (error || !data.user) throw new AppError('unavailable', 'Could not create the account. Try again.');
      return toAuthUser(data.user);
    },
    async setBanned(uid, banned) {
      // ~100 years; "none" lifts the ban.
      const { error } = await admin.updateUserById(uid, { ban_duration: banned ? '876000h' : 'none' });
      if (error) throw new AppError('unavailable', 'Could not update sign-in access. Try again.');
    },
    async deleteUser(uid) {
      const { error } = await admin.deleteUser(uid);
      if (error) throw new AppError('unavailable', 'Could not delete user account. Try again.');
    },
  };
}
