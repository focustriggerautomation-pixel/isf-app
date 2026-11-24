/**
 * Maps backend errors to clear, non-technical messages (§6.2: "UI shows
 * success or a clear error"). Raw error text from the server is shown only for
 * business-rule rejections, which the `api` Edge Function phrases for end users.
 */
const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'E-mail or password is incorrect.',
  'auth/invalid-email': 'Enter a valid e-mail address.',
  'auth/email-already-in-use': 'An account with this e-mail already exists. Try signing in.',
  'auth/weak-password':
    'Choose a stronger password: at least 8 characters, with an upper-case letter, a lower-case letter, a number and a symbol.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been suspended. Contact the event organisers.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/invalid-code': 'This code is wrong or has expired. Request a new one.',
  'auth/email-not-confirmed': 'Confirm your e-mail first: enter the code we sent you.',
  'auth/same-password': 'Choose a password different from your current one.',
  'auth/session-expired': 'Your session has expired. Please sign in again.',
};

/** Supabase Auth error codes → the app's auth codes above. */
const SUPABASE_AUTH_CODES: Record<string, string> = {
  invalid_credentials: 'auth/invalid-credential',
  user_not_found: 'auth/invalid-credential',
  email_address_invalid: 'auth/invalid-email',
  validation_failed: 'auth/invalid-email',
  user_already_exists: 'auth/email-already-in-use',
  email_exists: 'auth/email-already-in-use',
  weak_password: 'auth/weak-password',
  over_request_rate_limit: 'auth/too-many-requests',
  over_email_send_rate_limit: 'auth/too-many-requests',
  over_sms_send_rate_limit: 'auth/too-many-requests',
  user_banned: 'auth/user-disabled',
  otp_expired: 'auth/invalid-code',
  otp_disabled: 'auth/invalid-code',
  email_not_confirmed: 'auth/email-not-confirmed',
  same_password: 'auth/same-password',
  session_not_found: 'auth/session-expired',
  refresh_token_not_found: 'auth/session-expired',
};

const FUNCTION_MESSAGES: Record<string, string> = {
  'functions/unauthenticated': 'Your session has expired. Please sign in again.',
  'functions/permission-denied': 'You do not have permission to do this.',
  'functions/not-found': 'This record could not be found.',
  'functions/unavailable': 'The service is unreachable. Check your connection and try again.',
  'functions/deadline-exceeded': 'The request timed out. It may still complete — refresh before retrying.',
  'functions/internal': 'Something went wrong on our side. Please try again.',
};

/** Codes whose server message is written for end users and safe to show. */
const PASSTHROUGH = new Set([
  'functions/failed-precondition',
  'functions/invalid-argument',
  'functions/permission-denied',
  'functions/not-found',
]);

export class AppError extends Error {
  constructor(
    message: string,
    readonly code: string = 'app/unknown',
    readonly retryable: boolean = false,
    /** Machine-readable reason from the backend (e.g. `existing_registration`). */
    readonly reason: string | null = null,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

const RETRYABLE = new Set([
  'functions/unavailable',
  'functions/deadline-exceeded',
  'functions/internal',
  'auth/network-request-failed',
  'app/offline',
]);

const field = (error: unknown, key: string): string =>
  typeof error === 'object' && error && key in error ? String((error as Record<string, unknown>)[key] ?? '') : '';

/** Supabase Auth errors carry `__isAuthError`; network failures are AuthRetryableFetchError. */
function authCode(error: unknown): string {
  if (typeof error !== 'object' || !error || !('__isAuthError' in error)) return '';
  if (field(error, 'name') === 'AuthRetryableFetchError') return 'auth/network-request-failed';
  return SUPABASE_AUTH_CODES[field(error, 'code')] ?? '';
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const code = field(error, 'code');
  const raw = field(error, 'message');
  const details =
    typeof error === 'object' && error && 'details' in error ? (error as { details: unknown }).details : null;
  const reason =
    details && typeof details === 'object' && 'reason' in details
      ? String((details as { reason: unknown }).reason)
      : null;
  // API errors arrive as `functions/<code>`; the app's own auth codes as `auth/<code>`.
  const normalized = authCode(error) || (code.startsWith('auth/') || code.startsWith('functions/') ? code : '');
  if (AUTH_MESSAGES[normalized]) return new AppError(AUTH_MESSAGES[normalized], normalized, RETRYABLE.has(normalized));
  if (PASSTHROUGH.has(normalized) && raw) return new AppError(raw, normalized, false, reason);
  if (FUNCTION_MESSAGES[normalized]) {
    return new AppError(FUNCTION_MESSAGES[normalized], normalized, RETRYABLE.has(normalized), reason);
  }
  // Row-level security / privileges (Postgres 42501) and expired tokens (PostgREST PGRST301).
  if (code === '42501' || /permission denied|row-level security/i.test(raw)) {
    return new AppError('You do not have permission to view this.', 'db/permission-denied');
  }
  if (code === 'PGRST301' || /jwt expired/i.test(raw)) {
    return new AppError('Your session has expired. Please sign in again.', 'auth/session-expired');
  }
  if (/offline|network|failed to fetch/i.test(raw)) {
    return new AppError('You appear to be offline.', 'app/offline', true);
  }
  return new AppError('Something went wrong. Please try again.', normalized || 'app/unknown', true);
}

export const toUserMessage = (error: unknown): string => toAppError(error).message;
