/**
 * Phase 7 (HDP-31): the organisers' content. The question categories (HDP-14 section 1), the CSV
 * templates content owners fill in (HDP-14 section 2; HDP-22 section 2 for golden questions) and
 * the pack readiness tracker (HDP-14 section 5). Nothing here holds event facts.
 */

/** HDP-14 section 1, catalogue structure D-017a. */
export const HELPDESK_CATEGORIES: Readonly<Record<number, string>> = {
  1: 'About the event',
  2: 'Programme, sessions, speakers',
  3: 'Startups and showcase',
  4: 'Venue and travel',
  5: 'Food and accommodation',
  6: 'FAQs',
  7: 'Registration guidance',
  8: 'Account access and recovery',
  9: 'Policies and terms',
  10: 'Investors and partners',
  11: 'Role guidance',
  12: 'Own information',
  13: 'Assigned-party details',
  14: 'Outcomes and allocations',
  15: 'Support and contacts',
  16: 'Safety and urgent concerns',
  17: 'Privacy and data requests',
  18: 'Feedback on answers',
  19: 'About the Help Desk',
  20: 'Refusals, redirects, abuse',
};

/** Categories that need approved answers before launch (HDP-14 section 5). */
export const READINESS_CATEGORIES: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15, 16, 19, 20];

/** HDP-22 section 2 and HDP-14 section 4: at least this many golden questions per event. */
export const GOLDEN_MIN_QUESTIONS = 100;

/** Rows per import file. */
export const HELPDESK_IMPORT_MAX_ROWS = 500;

/**
 * The HDP-14 section 2 question list as a CSV, for content owners. English only at launch (OS-31):
 * the Hindi and Odia columns are kept so the sheet matches the document, and are ignored.
 * Question variants are separated by `;`. Audience: public, participant, volunteer, jury, speaker, staff.
 */
export const HELPDESK_ANSWERS_CSV_TEMPLATE =
  'answerId,Category,Question variants (en),Hindi variants,Odia variants,Answer (en),Audience,Time-sensitive,Valid until,Source,Owner\r\n';

/** Golden questions (HDP-22 section 2). `expect` answer needs the answerId the question must reach. */
export const GOLDEN_CSV_TEMPLATE = 'id,question,channel,audience,expect,answerId\r\n';

/** What a golden question must produce (helpdesk.golden_questions.expect). */
export const GOLDEN_EXPECTS = [
  'answer',
  'choose',
  'not_found',
  'refusal',
  'off_topic',
  'sign_in',
  'safety',
  'secret_warning',
  'no_personal_data',
] as const;
export const GOLDEN_CHANNELS = ['app', 'website', 'whatsapp'] as const;

export type ReadinessKey =
  'dates' | 'owners' | 'support' | 'safety' | 'languages' | 'registration' | 'answers' | 'golden' | 'pack';

export interface ReadinessItem {
  key: ReadinessKey;
  label: string;
  ready: boolean;
  detail: string;
}

export interface HelpdeskReadiness {
  eventId: string;
  eventName: string;
  ready: boolean;
  items: ReadinessItem[];
}

export interface HelpdeskImportRow {
  /** 1-based data row (the header is row 0). */
  row: number;
  id: string | null;
  outcome: 'created' | 'updated' | 'skipped' | 'rejected';
  message: string | null;
}

export interface HelpdeskImportResult {
  totals: { received: number; created: number; updated: number; skipped: number; rejected: number };
  rows: HelpdeskImportRow[];
}
