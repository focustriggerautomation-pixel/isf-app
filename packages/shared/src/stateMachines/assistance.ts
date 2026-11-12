/**
 * Assistance / incident request lifecycle. Visitors raise requests; the
 * assigned volunteer (or helpdesk) handles them and escalates to a faculty
 * coordinator when needed (§3.3, §11).
 */
import type { AssistanceStatus } from '../constants';
import { type Actor, canSuperviseTeam, isStaff, isSuperAdmin } from '../permissions';
import type { AssistanceAction } from '../schemas/operations';
import { reject, type Rejection } from './result';

interface AssistanceView {
  status: AssistanceStatus;
  requesterUid: string;
  teamId: string;
  assignedVolunteerId: string | null;
  escalatedToFacultyId: string | null;
}

/** Can the actor work on (not just read) the request? */
function isAssistanceHandler(actor: Actor, req: AssistanceView): boolean {
  if (isSuperAdmin(actor)) return true;
  // A former volunteer keeps no access to requests once their role is revoked.
  if (!isStaff(actor.role)) return false;
  if (req.assignedVolunteerId === actor.uid) return true;
  if (req.escalatedToFacultyId === actor.uid && actor.role === 'faculty') return true;
  if (actor.role === 'desk' && req.teamId === 'registration') return true;
  return canSuperviseTeam(actor, req.teamId);
}

interface Rule {
  from: readonly AssistanceStatus[];
  to: AssistanceStatus | null; // null = status unchanged (comment)
  who: 'handler' | 'requester' | 'participant';
}

const OPEN_STATES: readonly AssistanceStatus[] = ['open', 'acknowledged', 'in_progress', 'escalated'];

const RULES: Record<AssistanceAction, Rule> = {
  acknowledge: { from: ['open'], to: 'acknowledged', who: 'handler' },
  start: { from: ['open', 'acknowledged', 'escalated'], to: 'in_progress', who: 'handler' },
  escalate: { from: ['open', 'acknowledged', 'in_progress'], to: 'escalated', who: 'handler' },
  resolve: { from: OPEN_STATES, to: 'resolved', who: 'handler' },
  cancel: { from: ['open'], to: 'cancelled', who: 'requester' },
  comment: { from: OPEN_STATES, to: null, who: 'participant' },
};

type AssistanceDecision = { ok: true; to: AssistanceStatus } | Rejection;

export function evaluateAssistanceAction(
  req: AssistanceView,
  action: AssistanceAction,
  actor: Actor,
): AssistanceDecision {
  const rule = RULES[action];
  if (!rule.from.includes(req.status)) {
    return reject('invalid_transition', `Cannot ${action} a request that is ${req.status.replace('_', ' ')}.`);
  }
  const isRequester = req.requesterUid === actor.uid;
  const isHandler = isAssistanceHandler(actor, req);
  const allowed =
    rule.who === 'handler' ? isHandler : rule.who === 'requester' ? isRequester : isHandler || isRequester;
  if (!allowed) return reject('forbidden', `You are not allowed to ${action} this request.`);
  return { ok: true, to: rule.to ?? req.status };
}

export function availableAssistanceActions(req: AssistanceView, actor: Actor): AssistanceAction[] {
  return (Object.keys(RULES) as AssistanceAction[]).filter((a) => evaluateAssistanceAction(req, a, actor).ok);
}
