import { z } from 'zod';
import { operationId } from './common';

/**
 * Staff takeover of WhatsApp conversations (AI Help Desk HR-H-04). Retention HQ-29 (approved
 * 7 Nov 2026): content only while a takeover is needed, deleted within 24 hours after closing.
 */
export const TAKEOVER_STATUSES = ['requested', 'active', 'closed'] as const;
export type TakeoverStatus = (typeof TAKEOVER_STATUSES)[number];

/** Fixed close reasons: no free text, so the kept metadata holds no personal details (HQ-29 rule 3). */
export const TAKEOVER_CLOSE_REASONS = ['resolved', 'no_reply', 'not_needed', 'other'] as const;
export type TakeoverCloseReason = (typeof TAKEOVER_CLOSE_REASONS)[number];

/** Meta allows free-form replies only within 24 hours of the person's last message (HDP-09 section 4.3). */
export const WHATSAPP_REPLY_WINDOW_HOURS = 24;

/**
 * HQ-29 rule 4 (approved 7 Nov 2026): a handover never closed is closed as `expired` and its content
 * hard-deleted 7 days after it was opened (database job `helpdesk.wa_takeover_purge`).
 */
export const TAKEOVER_MAX_OPEN_DAYS = 7;

const takeoverId = z.uuid('Invalid takeover id');

export const listWhatsAppTakeoversInput = z.object({ includeClosed: z.boolean().default(false) });
export const takeoverIdInput = z.object({ id: takeoverId });
export const replyWhatsAppTakeoverInput = z.object({
  id: takeoverId,
  text: z.string().trim().min(1, 'Write a reply').max(1000, 'Replies must be at most 1,000 characters'),
  operationId,
});
export const closeWhatsAppTakeoverInput = z.object({
  id: takeoverId,
  reason: z.enum(TAKEOVER_CLOSE_REASONS),
  operationId,
});
export type ListWhatsAppTakeoversInput = z.input<typeof listWhatsAppTakeoversInput>;
export type TakeoverIdInput = z.infer<typeof takeoverIdInput>;
export type ReplyWhatsAppTakeoverInput = z.infer<typeof replyWhatsAppTakeoverInput>;
export type CloseWhatsAppTakeoverInput = z.infer<typeof closeWhatsAppTakeoverInput>;

/** Queue row: no message content and no phone number. */
export interface TakeoverSummary {
  id: string;
  status: TakeoverStatus;
  assignedTo: string | null;
  assignedName: string | null;
  requestedAt: string;
  claimedAt: string | null;
  lastUserAt: string;
  closedAt: string | null;
  messageCount: number;
  /** Free-form replies are possible (within 24 hours of the person's last message). */
  replyWindowOpen: boolean;
}

export interface TakeoverMessage {
  id: string;
  direction: 'in' | 'out';
  text: string;
  staffName: string | null;
  at: string;
}

export interface TakeoverDetail extends TakeoverSummary {
  messages: TakeoverMessage[];
}
