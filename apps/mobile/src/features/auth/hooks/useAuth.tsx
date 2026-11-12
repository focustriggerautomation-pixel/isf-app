import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearCache } from '@/lib/offline';
import { authRepository as defaultRepository } from '../repository';
import type { AuthRepository, AuthSession, RegisterAccount } from '../types';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  signIn: (email: string, password: string) => Promise<void>;
  register: (account: RegisterAccount) => Promise<{ confirmationRequired: boolean }>;
  confirmEmail: (email: string, code: string) => Promise<void>;
  resendConfirmation: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  completePasswordReset: (email: string, code: string, newPassword: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  repository = defaultRepository,
}: {
  children: ReactNode;
  repository?: AuthRepository;
}) {
  const [state, setState] = useState<{ status: AuthStatus; session: AuthSession | null }>({
    status: 'loading',
    session: null,
  });

  useEffect(
    () => repository.onSessionChanged((session) => setState({ status: session ? 'signedIn' : 'signedOut', session })),
    [repository],
  );

  const signIn = useCallback((email: string, password: string) => repository.signIn(email, password), [repository]);
  const register = useCallback((account: RegisterAccount) => repository.register(account), [repository]);
  const confirmEmail = useCallback((email: string, code: string) => repository.confirmEmail(email, code), [repository]);
  const resendConfirmation = useCallback((email: string) => repository.resendConfirmation(email), [repository]);
  const sendPasswordReset = useCallback((email: string) => repository.sendPasswordReset(email), [repository]);
  const completePasswordReset = useCallback(
    (email: string, code: string, newPassword: string) => repository.completePasswordReset(email, code, newPassword),
    [repository],
  );
  const refreshSession = useCallback(() => repository.refreshSession(), [repository]);
  const signOut = useCallback(async () => {
    // Cached personal and event data must not outlive the session (§12.1).
    await clearCache();
    await repository.signOut();
  }, [repository]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      signIn,
      register,
      confirmEmail,
      resendConfirmation,
      sendPasswordReset,
      completePasswordReset,
      refreshSession,
      signOut,
    }),
    [
      state,
      signIn,
      register,
      confirmEmail,
      resendConfirmation,
      sendPasswordReset,
      completePasswordReset,
      refreshSession,
      signOut,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** The current session; only call from screens behind the auth gate. */
export function useSession(): AuthSession {
  const { session } = useAuth();
  if (!session) throw new Error('useSession called while signed out');
  return session;
}
