/**
 * Prints a HELPDESK_SERVICE_KEY: a JWT for the `helpdesk_service` database role (docs/helpdesk
 * HDP-19), signed with the project's legacy JWT secret. The data API then runs the Help Desk's
 * requests as that role, which can use helpdesk.* and read the pack bucket, and nothing in public.
 *
 *   SUPABASE_JWT_SECRET=... npx tsx scripts/helpdesk-service-key.ts [days]
 *   npx supabase secrets set HELPDESK_SERVICE_KEY=<printed value>
 *
 * Rotate every 90 days (HDP-19 section 4). Local stack secret: `npx supabase status` (JWT secret).
 */
import { createHmac } from 'node:crypto';

const secret = process.env.SUPABASE_JWT_SECRET;
if (!secret || secret.length < 32) {
  console.error('Set SUPABASE_JWT_SECRET (at least 32 characters) to the project JWT secret.');
  process.exit(1);
}
const days = Number(process.argv[2] ?? 90);
if (!Number.isInteger(days) || days < 1 || days > 366) {
  console.error('Validity must be 1 to 366 days.');
  process.exit(1);
}

const b64 = (v: object | Buffer) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = b64({ alg: 'HS256', typ: 'JWT' });
const body = b64({ iss: 'supabase', role: 'helpdesk_service', iat: now, exp: now + days * 86_400 });
const sig = b64(createHmac('sha256', secret).update(`${head}.${body}`).digest());
console.log(`${head}.${body}.${sig}`);
