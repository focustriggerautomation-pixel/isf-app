/**
 * Phase 9 (HDP-31, event days): the Help Desk running modes (HDP-11 section 4). The on-call team
 * switches mode during an incident (HDP-23 playbooks P4 "everything is slow" and P6 "suspected data
 * leak or attack"; FM-13 switches to predefined only when a safety or refusal golden test fails).
 * The mode is read by the workers within 30 seconds and needs no pack rebuild, so it applies while
 * content publishing is stuck. "Fallback" is not here: it is not switched, it happens by itself
 * when the Help Desk cannot be reached at all.
 */
export const HELPDESK_MODES = ['normal', 'predefined_only', 'contacts_only'] as const;
export type HelpdeskMode = (typeof HELPDESK_MODES)[number];

export const HELPDESK_MODE_LABELS: Record<HelpdeskMode, string> = {
  normal: 'Normal',
  predefined_only: 'Predefined only',
  contacts_only: 'Contacts only',
};

/** What each mode does, in the words the on-call person needs (HDP-11 section 4). */
export const HELPDESK_MODE_MEANING: Record<HelpdeskMode, string> = {
  normal: 'Every enabled level answers.',
  predefined_only:
    'Approved answers and the contacts only: no search, no personal lookups, no AI step. Use when lookups or search are the problem (P4) or a safety golden test failed (FM-13).',
  contacts_only:
    'No answers at all: the urgent-safety route and the published contacts only. Use while a leak or attack is suspected (P6) or at the WhatsApp cost cap.',
};

export interface HelpdeskModeState {
  eventId: string;
  mode: HelpdeskMode;
  /** Why it was switched; required, and kept with the audit row. */
  reason: string;
  setAt: string;
  /** Display name of whoever switched it, or null for the default. */
  setBy: string | null;
}
