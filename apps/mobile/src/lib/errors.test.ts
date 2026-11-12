import { AppError, toAppError, toUserMessage } from './errors';

describe('error mapping', () => {
  it('hides raw auth errors behind friendly text', () => {
    expect(toUserMessage({ code: 'auth/invalid-credential', message: 'Invalid login credentials' })).toBe(
      'E-mail or password is incorrect.',
    );
  });

  it('passes through business-rule messages from functions', () => {
    const e = Object.assign(new Error('Only approved registrations can be checked in.'), {
      code: 'functions/failed-precondition',
    });
    expect(toUserMessage(e)).toBe('Only approved registrations can be checked in.');
  });

  it('does not leak internal errors', () => {
    const e = Object.assign(new Error('TypeError at line 42'), { code: 'functions/internal' });
    const mapped = toAppError(e);
    expect(mapped.message).not.toContain('line 42');
    expect(mapped.retryable).toBe(true);
  });

  it('keeps AppErrors as-is', () => {
    const e = new AppError('Custom', 'app/custom');
    expect(toAppError(e)).toBe(e);
  });
});

describe('Supabase error mapping', () => {
  const authError = (code: string, name = 'AuthApiError') => ({ __isAuthError: true, name, code, message: code });

  it('maps Supabase Auth codes to friendly text', () => {
    expect(toUserMessage(authError('invalid_credentials'))).toBe('E-mail or password is incorrect.');
    expect(toAppError(authError('user_already_exists')).code).toBe('auth/email-already-in-use');
    expect(toAppError(authError('otp_expired')).code).toBe('auth/invalid-code');
    expect(toAppError(authError('', 'AuthRetryableFetchError')).retryable).toBe(true);
  });

  it('maps row-level security denials and offline fetches', () => {
    expect(toAppError({ code: '42501', message: 'permission denied for table profiles' }).code).toBe(
      'db/permission-denied',
    );
    expect(toAppError({ message: 'TypeError: Network request failed' }).code).toBe('app/offline');
  });

  it('keeps the backend reason for business rules', () => {
    const e = toAppError({
      code: 'functions/failed-precondition',
      message: 'Link it with its reference code instead.',
      details: { reason: 'existing_registration' },
    });
    expect(e).toMatchObject({ message: 'Link it with its reference code instead.', reason: 'existing_registration' });
  });
});
