export type RejectionCode =
  'invalid_transition' | 'forbidden' | 'reason_required' | 'precondition_failed' | 'not_eligible';

export type Rejection = { ok: false; code: RejectionCode; message: string };

export type TransitionResult = { ok: true } | Rejection;

export const reject = (code: RejectionCode, message: string): Rejection => ({ ok: false, code, message });

export const hasReason = (reason: string | null | undefined): boolean => !!reason && reason.trim().length >= 3;
