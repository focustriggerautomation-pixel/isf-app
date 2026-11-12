/**
 * Phase 10 (HDP-31, after the event): the review (HDP-15 "after the event", HDP-23 section 4) and
 * the retention register. Both are read-only: nothing here deletes anything, and no retention
 * period is proposed, because the periods are the owner's to approve (HQ-11, HDP-08).
 */
import type { HelpdeskIncident } from './incidents';

export interface EventReviewTotals {
  /** Questions asked (every channel), from the stage counters. */
  asked: number;
  answered: number;
  notFound: number;
  refused: number;
  safety: number;
  handovers: number;
}

export interface EventReview {
  eventId: string;
  eventName: string;
  startDate: string;
  endDate: string;
  generatedAt: string;
  totals: EventReviewTotals;
  byChannel: { channel: string; asked: number }[];
  /** The answers people actually reached, most used first. */
  topAnswers: { answerId: string; count: number }[];
  /** What people asked that nothing answered: the to-write list for the next event. */
  unmatched: { topic: string; channel: string; count: number }[];
  feedback: { answerId: string; reason: string; count: number }[];
  incidents: HelpdeskIncident[];
  /** Every mode switch during the event, from the audit log (HDP-11 section 4). */
  modeSwitches: { at: string; mode: string; previous: string; reason: string }[];
  scans: { at: string; overall: string; failing: string[] }[];
  retention: RetentionRow[];
}

/**
 * One store of Help Desk data after the event. `holds` says what is in it in plain words and
 * `decision` names what the owner still has to approve before anything may be deleted (HQ-11).
 * `rows` and `oldest` are facts read now, so the owner decides against real numbers.
 */
export interface RetentionRow {
  table: string;
  holds: string;
  personalData: boolean;
  rows: number;
  oldest: string | null;
  decision: string;
}

/** The one deletion job that exists, approved on 7 Nov 2026 (HQ-29). */
export const APPROVED_DELETION_JOBS = ['helpdesk.wa_takeover_purge'] as const;
