import { z } from 'zod';
import { REGISTRATION_CATEGORIES, REGISTRATION_STATUSES } from '../constants';
import { docId, email, isoInstant, operationId, optionalText, phone, reason, requiredText } from './common';

const arrivalInput = z.object({
  mode: z.enum(['train', 'bus', 'flight', 'car', 'other']).nullable().default(null),
  expectedAt: isoInstant.nullable().default(null),
  pickupRequired: z.boolean().default(false),
  pickupPoint: optionalText(120),
  notes: optionalText(500),
});

/** Visitor self-registration (or Super Admin manual entry) through the mobile channel. */
export const createRegistrationInput = z.object({
  operationId,
  fullName: requiredText(2, 120, 'Full name'),
  organisation: optionalText(160),
  category: z.enum(REGISTRATION_CATEGORIES),
  phone: phone.optional().nullable(),
  /** Only honoured for Super Admin manual entries; visitors use their account e-mail. */
  email: email.optional().nullable(),
  arrival: arrivalInput.optional(),
  accessibilityNeeds: optionalText(500),
  /** Visitors may keep a draft before submitting. */
  submit: z.boolean().default(true),
});
export type CreateRegistrationInput = z.infer<typeof createRegistrationInput>;

/** Fields a visitor may change on their own registration (§4 footnote). */
export const updateMyRegistrationInput = z.object({
  registrationId: docId,
  organisation: optionalText(160),
  phone: phone.optional().nullable(),
  arrival: arrivalInput.optional(),
  accessibilityNeeds: optionalText(500),
  accommodationNotes: optionalText(500),
  submit: z.boolean().optional(),
});
export type UpdateMyRegistrationInput = z.infer<typeof updateMyRegistrationInput>;

const referenceCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^ISF26-[0-9A-HJKMNP-TV-Z]{8}$/, 'Enter a reference like ISF26-AB12CD34');

/**
 * Link an existing registration to the caller's account: by its reference code, or with no
 * code by the caller's verified e-mail alone (a Google Form registration imported by staff).
 */
export const linkRegistrationInput = z.object({ referenceCode: referenceCode.optional() });
export type LinkRegistrationInput = z.infer<typeof linkRegistrationInput>;

export const changeRegistrationStatusInput = z.object({
  registrationId: docId,
  toStatus: z.enum(REGISTRATION_STATUSES),
  reason: reason.optional(),
  expectedVersion: z.number().int().nonnegative().optional(),
});
export type ChangeRegistrationStatusInput = z.infer<typeof changeRegistrationStatusInput>;

/** One record from the website (API) or a CSV row. Raw category/status are mapped server-side. */
export const importRecordInput = z.object({
  sourceRecordId: z.string().trim().min(1, 'sourceRecordId is required').max(200),
  fullName: requiredText(2, 120, 'fullName'),
  email: email.optional().nullable(),
  phone: phone.optional().nullable(),
  organisation: optionalText(160),
  category: optionalText(60),
  status: optionalText(40),
  sourceUpdatedAt: isoInstant.optional().nullable(),
  arrivalMode: z.enum(['train', 'bus', 'flight', 'car', 'other']).optional().nullable(),
  arrivalExpectedAt: isoInstant.optional().nullable(),
  pickupRequired: z.boolean().optional().nullable(),
  accessibilityNeeds: optionalText(500),
});

export const IMPORT_MAX_RECORDS = 500;
const IMPORT_CSV_MAX_BYTES = 2_000_000;

export const importCsvInput = z.object({
  operationId,
  sourceSystem: z.enum(['website', 'csv_import']),
  csv: z.string().min(1).max(IMPORT_CSV_MAX_BYTES, 'CSV is larger than 2 MB; split it into several files'),
});
export type ImportCsvInput = z.infer<typeof importCsvInput>;

export const importApiBody = z.object({
  sourceSystem: z.enum(['website', 'api']),
  records: z.array(importRecordInput).min(1).max(IMPORT_MAX_RECORDS),
});

/** QR tokens are 32 random bytes, base64url (43 chars). */
const passToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Not an ISF pass');

export const checkInInput = z
  .object({
    token: passToken.optional(),
    registrationId: docId.optional(),
    operationId,
  })
  .refine((v) => (v.token ? 1 : 0) + (v.registrationId ? 1 : 0) === 1, {
    message: 'Provide either a scanned pass or a registration',
  });
export type CheckInInput = z.infer<typeof checkInInput>;

export const reverseCheckInInput = z.object({ registrationId: docId, reason });
export type ReverseCheckInInput = z.infer<typeof reverseCheckInInput>;

export const searchRegistrationsInput = z.object({
  query: z.string().trim().min(2, 'Type at least 2 characters').max(80),
});
export type SearchRegistrationsInput = z.infer<typeof searchRegistrationsInput>;

export const assignVolunteerInput = z.object({
  registrationId: docId,
  volunteerUserId: docId,
  reason: optionalText(500),
});
export type AssignVolunteerInput = z.infer<typeof assignVolunteerInput>;

export const reassignVolunteerInput = z.object({
  registrationId: docId,
  volunteerUserId: docId,
  reason,
  /** Guards against reassigning on top of a change made by someone else. */
  expectedAssignmentId: docId.optional(),
});
export type ReassignVolunteerInput = z.infer<typeof reassignVolunteerInput>;

export const endAssignmentInput = z.object({ assignmentId: docId, reason });
export type EndAssignmentInput = z.infer<typeof endAssignmentInput>;
