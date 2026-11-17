/**
 * The few Supabase Auth operations the trusted layer needs. Production uses
 * the Auth admin API (service role key, Edge Function only); tests use an
 * in-process fake over the stubbed auth.users table.
 */
export interface AuthUser {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  displayName: string | null;
}

export interface AuthAdmin {
  getUserById(uid: string): Promise<AuthUser | null>;
  getUserByEmail(email: string): Promise<AuthUser | null>;
  /** Creates an account without a password; the person sets one through password reset. */
  createUser(input: { email: string; displayName: string }): Promise<AuthUser>;
  /** Block or allow sign-in (suspension). RLS and the functions already deny suspended accounts. */
  setBanned(uid: string, banned: boolean): Promise<void>;
  /** Permanently delete an auth account and revoke its session tokens. */
  deleteUser(uid: string): Promise<void>;
}

let current: AuthAdmin | null = null;

export function setAuthAdmin(admin: AuthAdmin): void {
  current = admin;
}

export function authAdmin(): AuthAdmin {
  if (!current) throw new Error('Auth admin is not configured');
  return current;
}
