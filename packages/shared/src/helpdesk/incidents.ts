/**
 * Phase 9 (HDP-31, event days): the incident log, the phase's exit criterion. One row per incident
 * the on-call team handles, named by the HDP-23 section 3 playbook it followed, and closed by the
 * blameless review within 3 days (section 4). No message text, no personal data: a trace ID, the
 * codes and the team's own notes.
 */
export const HELPDESK_PLAYBOOKS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'other'] as const;
export type HelpdeskPlaybook = (typeof HELPDESK_PLAYBOOKS)[number];

/** HDP-23 section 3, so the on-call person picks the right one without the document. */
export const HELPDESK_PLAYBOOK_LABELS: Record<HelpdeskPlaybook, string> = {
  P1: 'P1 · Wrong answer',
  P2: 'P2 · Not answering on WhatsApp',
  P3: 'P3 · Personal questions fail in the app',
  P4: 'P4 · Everything is slow',
  P5: 'P5 · Help Desk is down',
  P6: 'P6 · Suspected data leak or attack',
  P7: 'P7 · Safety route missing or wrong',
  other: 'Other',
};

export const HELPDESK_INCIDENT_SEVERITIES = ['minor', 'major', 'critical'] as const;
export type HelpdeskIncidentSeverity = (typeof HELPDESK_INCIDENT_SEVERITIES)[number];

export const HELPDESK_INCIDENT_STATUSES = ['open', 'resolved', 'reviewed'] as const;
export type HelpdeskIncidentStatus = (typeof HELPDESK_INCIDENT_STATUSES)[number];

/** HDP-23 section 4: the review is due this many days after the incident is resolved. */
export const INCIDENT_REVIEW_DAYS = 3;

export interface HelpdeskIncident {
  id: string;
  eventId: string;
  playbook: HelpdeskPlaybook;
  severity: HelpdeskIncidentSeverity;
  status: HelpdeskIncidentStatus;
  summary: string;
  detail: string;
  traceId: string | null;
  packVersion: number | null;
  modeUsed: string | null;
  startedAt: string;
  resolvedAt: string | null;
  review: string | null;
  reviewedAt: string | null;
}

/** A resolved incident whose blameless review is past due (HDP-23 section 4). */
export function reviewOverdue(incident: HelpdeskIncident, now: Date = new Date()): boolean {
  if (incident.status !== 'resolved' || !incident.resolvedAt) return false;
  return now.getTime() - Date.parse(incident.resolvedAt) > INCIDENT_REVIEW_DAYS * 86_400_000;
}
