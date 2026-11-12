import type { Rejection } from '@isf/shared';

type ErrorCode =
  | 'unauthenticated'
  | 'permission-denied'
  | 'invalid-argument'
  | 'not-found'
  | 'failed-precondition'
  | 'unavailable'
  | 'internal';

/**
 * Error returned to the app. Messages are written for end users and never
 * include internal details, tokens or other people's data.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: { reason?: string; field?: string },
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** HTTP status the Edge Function answers with for each error code. */
export const HTTP_STATUS: Record<ErrorCode, number> = {
  unauthenticated: 401,
  'permission-denied': 403,
  'invalid-argument': 400,
  'not-found': 404,
  'failed-precondition': 409,
  unavailable: 503,
  internal: 500,
};

export const unauthenticated = (message = 'Please sign in again.') => new AppError('unauthenticated', message);
export const permissionDenied = (message = 'You do not have permission to do this.') =>
  new AppError('permission-denied', message);
export const invalidArgument = (message: string, field?: string) =>
  new AppError('invalid-argument', message, field ? { field } : undefined);
export const notFound = (message = 'This record could not be found.') => new AppError('not-found', message);
export const failedPrecondition = (message: string, reason?: string) =>
  new AppError('failed-precondition', message, reason ? { reason } : undefined);

/** Map a shared state-machine rejection to an AppError. */
export function fromRejection(rejection: Rejection): AppError {
  switch (rejection.code) {
    case 'forbidden':
      return permissionDenied(rejection.message);
    case 'reason_required':
      return invalidArgument(rejection.message, 'reason');
    case 'invalid_transition':
    case 'precondition_failed':
    case 'not_eligible':
      return failedPrecondition(rejection.message, rejection.code);
  }
}
