/**
 * The AI Help Desk reply as the app shows it (docs/helpdesk HDP-09 section 2). Mirrors the
 * `helpdesk` Edge Function's JSON; the app never decides answers itself.
 */
export const FEEDBACK_REASONS = [
  { value: 'wrong', label: 'Wrong' },
  { value: 'out_of_date', label: 'Out of date' },
  { value: 'unclear', label: 'Unclear' },
  { value: 'missing', label: 'Missing detail' },
  { value: 'other', label: 'Other' },
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number]['value'];

export interface HelpdeskContact {
  label: string;
  phone?: string | null;
  email?: string | null;
}

export interface HelpdeskReply {
  traceId: string;
  outcome: string;
  text: string;
  safety: { route: string | null; guidance: string | null; contacts: HelpdeskContact[] } | null;
  secretWarning: string | null;
  answerId: string | null;
  source: { asOf: string | null; updatedAt: string } | null;
  choices: { id: string; label: string }[];
  suggestions: { id: string; label: string }[];
  handover: { available: boolean; suggested: boolean };
  handoverText: string | null;
}

export type HelpdeskAction =
  | { type: 'start' }
  | { type: 'ask'; message: string; misses: number }
  | { type: 'choose'; answerId: string; misses: number }
  | { type: 'handover'; description: string; confirm: boolean; operationId?: string }
  | { type: 'feedback'; answerId: string; reason: FeedbackReason };
