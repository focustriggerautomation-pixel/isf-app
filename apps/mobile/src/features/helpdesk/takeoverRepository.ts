/**
 * WhatsApp staff takeover (AI Help Desk HR-H-04) through the `api` function. The conversation is
 * stored encrypted in the backend and read only through these audited operations; nothing is
 * cached on the device.
 */
import {
  FUNCTION_NAMES,
  type CloseWhatsAppTakeoverInput,
  type ListWhatsAppTakeoversInput,
  type ReplyWhatsAppTakeoverInput,
  type TakeoverDetail,
  type TakeoverIdInput,
  type TakeoverSummary,
} from '@isf/shared';
import { newOperationId } from '@/lib/ids';
import { callFunction } from '@/lib/supabase';

export const takeoverRepository = {
  newOperationId,
  list: (input: ListWhatsAppTakeoversInput = {}) =>
    callFunction<ListWhatsAppTakeoversInput, { takeovers: TakeoverSummary[] }>(
      FUNCTION_NAMES.listWhatsAppTakeovers,
      input,
    ),
  get: (id: string) => callFunction<TakeoverIdInput, TakeoverDetail>(FUNCTION_NAMES.getWhatsAppTakeover, { id }),
  claim: (id: string) => callFunction<TakeoverIdInput, { id: string }>(FUNCTION_NAMES.claimWhatsAppTakeover, { id }),
  reply: (input: ReplyWhatsAppTakeoverInput) =>
    callFunction<ReplyWhatsAppTakeoverInput, { id: string }>(FUNCTION_NAMES.replyWhatsAppTakeover, input),
  close: (input: CloseWhatsAppTakeoverInput) =>
    callFunction<CloseWhatsAppTakeoverInput, { id: string; notified: boolean }>(
      FUNCTION_NAMES.closeWhatsAppTakeover,
      input,
    ),
};
