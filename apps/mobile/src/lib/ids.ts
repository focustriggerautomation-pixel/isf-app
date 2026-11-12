import { randomUUID } from 'expo-crypto';

/** Unique ID for an idempotent operation (§12.3). */
export function newOperationId(): string {
  return randomUUID().replace(/-/g, '');
}
