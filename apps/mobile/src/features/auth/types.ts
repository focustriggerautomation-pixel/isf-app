import type { Capability, Role, UserPreferences, UserScope } from '@isf/shared';

/**
 * The signed-in user as the app sees it. Role, caps and scope come from the
 * live profile row (changed only by the backend); identity from Supabase Auth.
 */
export interface AuthSession {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: Role;
  caps: Capability[];
  phone: string | null;
  scope: UserScope;
  preferences: UserPreferences;
}

export type Unsubscribe = () => void;

export interface RegisterAccount {
  displayName: string;
  email: string;
  password: string;
}

export interface AuthRepository {
  /** Emits the current session (null when signed out) and every change. */
  onSessionChanged(listener: (session: AuthSession | null) => void): Unsubscribe;
  signIn(email: string, password: string): Promise<void>;
  /**
   * Create a visitor account. When the project requires e-mail confirmation
   * the account is not signed in yet: `confirmationRequired` is true and the
   * 6-digit code from the e-mail completes sign-up via `confirmEmail`.
   */
  register(account: RegisterAccount): Promise<{ confirmationRequired: boolean }>;
  confirmEmail(email: string, code: string): Promise<void>;
  resendConfirmation(email: string): Promise<void>;
  /** E-mails a 6-digit reset code (also used by invited staff to set a first password). */
  sendPasswordReset(email: string): Promise<void>;
  /** Verify the reset code, set the new password and sign in. */
  completePasswordReset(email: string, code: string, newPassword: string): Promise<void>;
  /** Reload the user and profile (e.g. after confirming an e-mail elsewhere). */
  refreshSession(): Promise<void>;
  signOut(): Promise<void>;
}
