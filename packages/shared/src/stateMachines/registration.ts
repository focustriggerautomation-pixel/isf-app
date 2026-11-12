/**
 * Registration lifecycle (§8.1). Only Super Admin, the registration's owner
 * (limited) or trusted imports may move a registration between states.
 * Approval never implies check-in.
 */
import type { CheckInStatus, RegistrationStatus } from '../constants';
import { hasReason, reject, type TransitionResult } from './result';

export type RegistrationActor = 'owner' | 'super_admin' | 'system';

interface Rule {
  from: readonly RegistrationStatus[];
  to: RegistrationStatus;
  actors: readonly RegistrationActor[];
  /** Actors that must provide a reason for this transition. */
  reasonFrom: readonly RegistrationActor[];
}

const REVIEWABLE = ['submitted', 'under_review', 'waitlisted'] as const satisfies readonly RegistrationStatus[];

const REGISTRATION_TRANSITIONS: readonly Rule[] = [
  { from: ['draft'], to: 'submitted', actors: ['owner', 'system', 'super_admin'], reasonFrom: [] },
  { from: ['submitted'], to: 'under_review', actors: ['super_admin', 'system'], reasonFrom: [] },
  { from: REVIEWABLE, to: 'approved', actors: ['super_admin', 'system'], reasonFrom: [] },
  { from: ['submitted', 'under_review'], to: 'waitlisted', actors: ['super_admin', 'system'], reasonFrom: [] },
  { from: REVIEWABLE, to: 'rejected', actors: ['super_admin', 'system'], reasonFrom: ['super_admin'] },
  { from: ['approved', 'rejected'], to: 'under_review', actors: ['super_admin'], reasonFrom: ['super_admin'] },
  {
    from: ['draft', 'submitted', 'under_review', 'waitlisted', 'approved'],
    to: 'cancelled',
    actors: ['owner', 'super_admin', 'system'],
    reasonFrom: ['super_admin'],
  },
];

interface RegistrationTransitionRequest {
  from: RegistrationStatus;
  to: RegistrationStatus;
  actor: RegistrationActor;
  reason?: string | null;
  checkInStatus: CheckInStatus;
}

export function checkRegistrationTransition(req: RegistrationTransitionRequest): TransitionResult {
  if (req.from === req.to) {
    return reject('invalid_transition', `Registration is already ${req.to}.`);
  }
  const rule = REGISTRATION_TRANSITIONS.find((r) => r.to === req.to && r.from.includes(req.from));
  if (!rule) {
    return reject('invalid_transition', `A registration cannot move from ${req.from} to ${req.to}.`);
  }
  if (!rule.actors.includes(req.actor)) {
    return reject('forbidden', `You are not allowed to move a registration to ${req.to}.`);
  }
  if (rule.reasonFrom.includes(req.actor) && !hasReason(req.reason)) {
    return reject('reason_required', `A reason is required to move a registration to ${req.to}.`);
  }
  // Approval and attendance are separate, but a checked-in visitor's approval
  // cannot be withdrawn until the check-in is reversed (§8.2).
  if (req.checkInStatus === 'checked_in' && (req.to === 'cancelled' || req.to === 'under_review')) {
    return reject('precondition_failed', 'Reverse the check-in before changing this registration.');
  }
  return { ok: true };
}

/** Targets the actor could choose from `from` (ignoring reason requirements). */
export function allowedRegistrationTargets(
  from: RegistrationStatus,
  actor: RegistrationActor,
  checkInStatus: CheckInStatus = 'not_checked_in',
): RegistrationStatus[] {
  return REGISTRATION_TRANSITIONS.filter((r) => r.from.includes(from) && r.actors.includes(actor))
    .map((r) => r.to)
    .filter((to) => checkRegistrationTransition({ from, to, actor, reason: 'xxx', checkInStatus }).ok);
}

/**
 * Status mapping for website/CSV records (§7.4: "status and field mappings are
 * explicit"). Unknown values land in `submitted` for review.
 */
const SOURCE_STATUS_MAP: Record<string, RegistrationStatus> = {
  registered: 'submitted',
  submitted: 'submitted',
  pending: 'submitted',
  new: 'submitted',
  'under review': 'under_review',
  under_review: 'under_review',
  review: 'under_review',
  approved: 'approved',
  confirmed: 'approved',
  accepted: 'approved',
  rejected: 'rejected',
  declined: 'rejected',
  cancelled: 'cancelled',
  canceled: 'cancelled',
  withdrawn: 'cancelled',
  waitlisted: 'waitlisted',
  waitlist: 'waitlisted',
  'wait listed': 'waitlisted',
};

export function mapSourceStatus(raw: string | null | undefined): RegistrationStatus {
  if (!raw) return 'submitted';
  return SOURCE_STATUS_MAP[raw.trim().toLowerCase()] ?? 'submitted';
}
