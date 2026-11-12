import { z } from 'zod';

/** Record ID: UUIDs and slugs. */
export const docId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid identifier');

/** Client-generated operation ID used for idempotent retries (§12.3). */
export const operationId = z
  .string()
  .min(8)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid operation id');

export const reason = z.string().trim().min(3, 'Please give a reason (at least 3 characters)').max(500);
export const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();
export const requiredText = (min: number, max: number, label = 'This field') =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

export const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 ()-]{6,19}$/, 'Enter a valid phone number');

export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid e-mail address'));

/** ISO-8601 instant with an explicit offset or `Z`. Stored as UTC. */
export const isoInstant = z.iso.datetime({ offset: true, message: 'Invalid date/time' });
