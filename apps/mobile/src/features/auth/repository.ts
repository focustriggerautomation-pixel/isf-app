/**
 * Auth repository selection. Production builds always use Supabase Auth.
 * `EXPO_PUBLIC_AUTH_MODE=mock` (development only) runs the UI without a
 * backend; it grants nothing on the server.
 */
import { FUNCTION_NAMES, type UpdateMyProfileInput } from '@isf/shared';
import { callFunction } from '@/lib/supabase';
import { createSupabaseAuthRepository } from './supabaseRepository';
import type { AuthRepository } from './types';

// Written against process.env directly so the bundler inlines it: production
// bundles drop the mock (and its demo logins) instead of merely not using it.
const useMock = process.env.EXPO_PUBLIC_APP_ENV !== 'production' && process.env.EXPO_PUBLIC_AUTH_MODE === 'mock';

export const authRepository: AuthRepository = useMock
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('./mockRepository') as typeof import('./mockRepository')).createMockAuthRepository()
  : createSupabaseAuthRepository();

export const profileRepository = {
  update: (input: UpdateMyProfileInput) =>
    callFunction<UpdateMyProfileInput, { ok: true }>(FUNCTION_NAMES.updateMyProfile, input),
};
