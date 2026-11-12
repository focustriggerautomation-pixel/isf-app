import type { Sql } from '../core/db';
import { hashToken, newPassToken } from './codes';

/** Issue a QR pass (the caller has already checked that none exists). */
export async function issuePass(tx: Sql, registrationId: string): Promise<void> {
  const token = newPassToken();
  await tx.query(
    `insert into public.registration_passes (registration_id, token, token_hash, active) values ($1::uuid, $2, $3, true)`,
    [registrationId, token, await hashToken(token)],
  );
}

export async function hasPass(tx: Sql, registrationId: string): Promise<boolean> {
  const rows = await tx.query(`select 1 from public.registration_passes where registration_id = $1::uuid`, [
    registrationId,
  ]);
  return rows.length > 0;
}
