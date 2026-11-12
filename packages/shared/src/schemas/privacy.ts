import { z } from 'zod';
import { operationId, reason } from './common';

/**
 * Privacy (R-10, HDP-18 sections 4 and 5). Scope chosen by the owner on 7 Nov 2026 while HQ-11 is
 * open: consent records and a data-request route. The privacy notice text comes from ISF.
 */
export const CONSENT_PURPOSES = ['whatsapp_updates'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export const DATA_REQUEST_KINDS = ['export', 'delete', 'correct'] as const;
export type DataRequestKind = (typeof DATA_REQUEST_KINDS)[number];
export const DATA_REQUEST_STATUSES = ['open', 'in_progress', 'done', 'rejected'] as const;
export type DataRequestStatus = (typeof DATA_REQUEST_STATUSES)[number];

/** Shown until ISF supplies the approved privacy notice (HQ-11). */
export const PRIVACY_NOTICE_VERSION = 'placeholder-2026-11-07';

export const setMyConsentInput = z.object({ purpose: z.enum(CONSENT_PURPOSES), granted: z.boolean() });
export type SetMyConsentInput = z.infer<typeof setMyConsentInput>;

export const createDataRequestInput = z.object({ kind: z.enum(DATA_REQUEST_KINDS), operationId });
export type CreateDataRequestInput = z.infer<typeof createDataRequestInput>;

export const updateDataRequestInput = z.object({
  id: z.uuid(),
  status: z.enum(['in_progress', 'done', 'rejected']),
  reason,
});
export type UpdateDataRequestInput = z.infer<typeof updateDataRequestInput>;

export interface DataRequestModel {
  id: string;
  userId: string;
  kind: DataRequestKind;
  status: DataRequestStatus;
  createdAt: string;
  handledAt: string | null;
}
