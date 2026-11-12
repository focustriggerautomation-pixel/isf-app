import { z } from 'zod';
import { ACCOUNT_STATUSES, CAPABILITIES, CAPABILITY_ROLES, ROLES, TEAM_IDS } from '../constants';
import { docId, email, operationId, phone, reason, requiredText } from './common';

export const loginInput = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
});

export const registerAccountInput = z
  .object({
    displayName: requiredText(2, 80, 'Name'),
    email,
    password: z.string().min(8, 'Use at least 8 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const forgotPasswordInput = z.object({ email });

/** The 6-digit code Supabase Auth e-mails for sign-up confirmation and password reset. */
const emailCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code from the e-mail');

export const confirmEmailInput = z.object({ code: emailCode });

export const resetPasswordInput = z
  .object({
    code: emailCode,
    password: z.string().min(8, 'Use at least 8 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const capsForRole = <T extends { role: (typeof ROLES)[number]; caps: (typeof CAPABILITIES)[number][] }>(v: T) =>
  v.caps.every((c) => CAPABILITY_ROLES[c].includes(v.role));

export const setUserRoleInput = z
  .object({
    uid: docId,
    role: z.enum(ROLES),
    caps: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).default([]),
    reason,
  })
  .refine(capsForRole, { message: 'Capability not allowed for this role', path: ['caps'] });
export type SetUserRoleInput = z.infer<typeof setUserRoleInput>;

export const inviteUserInput = z
  .object({
    email,
    displayName: requiredText(2, 80, 'Name'),
    role: z.enum(ROLES),
    caps: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).default([]),
    teamIds: z.array(z.enum(TEAM_IDS)).max(8).default([]),
  })
  .refine(capsForRole, { message: 'Capability not allowed for this role', path: ['caps'] });
export type InviteUserInput = z.infer<typeof inviteUserInput>;

export const setAccountStatusInput = z.object({
  uid: docId,
  status: z.enum(ACCOUNT_STATUSES),
  reason,
});
export type SetAccountStatusInput = z.infer<typeof setAccountStatusInput>;

export const updateMyProfileInput = z.object({
  operationId,
  displayName: requiredText(2, 80, 'Name').optional(),
  phone: phone.nullable().optional(),
  preferences: z
    .object({
      notifications: z.boolean(),
      shareContactWithVisitors: z.boolean(),
    })
    .partial()
    .optional(),
});
export type UpdateMyProfileInput = z.infer<typeof updateMyProfileInput>;
