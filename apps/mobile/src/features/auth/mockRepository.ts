import { EMPTY_SCOPE, type Role } from '@isf/shared';
import { AppError } from '@/lib/errors';
import type { AuthRepository, AuthSession } from './types';

/**
 * In-memory auth used by tests and offline UI demos. Never used in builds that
 * talk to Supabase; it grants nothing on the backend.
 */
export const MOCK_PASSWORD = 'Jathara@2026';

const demo = (role: Role, name: string): AuthSession => ({
  uid: `demo-${role}`,
  email: `${role.replace('_', '-')}@demo.isf.local`,
  emailVerified: true,
  displayName: name,
  role,
  caps: role === 'desk' ? ['assignVisitors'] : role === 'lead' ? ['approveTasks'] : [],
  phone: null,
  scope: EMPTY_SCOPE,
  preferences: { notifications: true, shareContactWithVisitors: false },
});

export const MOCK_ACCOUNTS: AuthSession[] = [
  demo('visitor', 'Demo Visitor'),
  demo('volunteer', 'Demo Volunteer'),
  demo('faculty', 'Demo Faculty'),
  demo('desk', 'Demo Desk'),
  demo('lead', 'Demo Lead'),
  demo('super_admin', 'Demo Admin'),
  demo('jury', 'Demo Jury'),
  demo('speaker', 'Demo Speaker'),
];

export function createMockAuthRepository(initial: AuthSession | null = null): AuthRepository {
  let session = initial;
  const accounts = new Map(MOCK_ACCOUNTS.map((a) => [a.email, a]));
  const listeners = new Set<(s: AuthSession | null) => void>();
  const emit = () => listeners.forEach((l) => l(session));

  return {
    onSessionChanged(listener) {
      listeners.add(listener);
      listener(session);
      return () => listeners.delete(listener);
    },
    async signIn(email, password) {
      const account = accounts.get(email.trim().toLowerCase());
      if (!account || password !== MOCK_PASSWORD) {
        throw new AppError('E-mail or password is incorrect.', 'auth/invalid-credential');
      }
      session = account;
      emit();
    },
    async register({ displayName, email }) {
      const key = email.trim().toLowerCase();
      if (accounts.has(key))
        throw new AppError('An account with this e-mail already exists.', 'auth/email-already-in-use');
      const created: AuthSession = { ...demo('visitor', displayName), uid: `demo-${accounts.size}`, email: key };
      accounts.set(key, created);
      session = created;
      emit();
      return { confirmationRequired: false };
    },
    async confirmEmail() {},
    async resendConfirmation() {},
    async sendPasswordReset() {},
    async completePasswordReset() {},
    async refreshSession() {
      emit();
    },
    async signOut() {
      session = null;
      emit();
    },
  };
}
