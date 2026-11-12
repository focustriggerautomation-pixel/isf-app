/**
 * Check-in lifecycle (§8.2): Not Checked In → Checked In → Check-in Reversed
 * (authorised correction) → Checked In. A duplicate scan of a checked-in pass
 * returns the existing record instead of creating a new one.
 */
import type { CheckInStatus, RegistrationStatus, Role } from '../constants';
import { hasReason, reject, type Rejection } from './result';

type CheckInDecision = { ok: true; kind: 'create' } | { ok: true; kind: 'duplicate' } | Rejection;

export function evaluateCheckIn(input: {
  registrationStatus: RegistrationStatus;
  checkInStatus: CheckInStatus;
  actorRole: Role;
}): CheckInDecision {
  if (input.actorRole !== 'desk' && input.actorRole !== 'super_admin') {
    return reject('forbidden', 'Only registration desk staff can check visitors in.');
  }
  if (input.checkInStatus === 'checked_in') {
    return { ok: true, kind: 'duplicate' };
  }
  if (input.registrationStatus !== 'approved') {
    return reject(
      'not_eligible',
      `Registration is ${input.registrationStatus.replace('_', ' ')}; only approved registrations can be checked in.`,
    );
  }
  return { ok: true, kind: 'create' };
}

type ReverseDecision = { ok: true } | Rejection;

export function evaluateReverseCheckIn(input: {
  checkInStatus: CheckInStatus;
  actorRole: Role;
  reason: string | null | undefined;
}): ReverseDecision {
  if (input.actorRole !== 'super_admin') {
    return reject('forbidden', 'Only Super Admin can reverse a check-in.');
  }
  if (input.checkInStatus !== 'checked_in') {
    return reject('invalid_transition', 'Only a checked-in visitor can have their check-in reversed.');
  }
  if (!hasReason(input.reason)) {
    return reject('reason_required', 'A reason is required to reverse a check-in.');
  }
  return { ok: true };
}
