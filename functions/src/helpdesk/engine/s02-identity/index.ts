/**
 * S2 identity and audience (G-IN-06, D-013a). The audience comes only from the verified token: for
 * the app, the user's live role read by helpdesk_api.whoami(); for the website and OTP-verified
 * WhatsApp, "public". Nothing in the message text can change it. A token that is invalid or expired
 * is treated as public (TOKEN_EXPIRED).
 */
import type { Channel, HelpdeskPorts, Identity } from '../../types';

export type IdentityResult = { identity: Identity; code: 'PASS' | 'TOKEN_EXPIRED' | 'DB_UNREACHABLE' };

const PUBLIC: Identity = { audience: 'public', signedIn: false, token: null };

export async function resolveIdentity(
  ports: Pick<HelpdeskPorts, 'whoami'>,
  channel: Channel,
  token: string | null,
  eventId: string,
): Promise<IdentityResult> {
  if (channel !== 'app' || !token) return { identity: PUBLIC, code: 'PASS' };
  try {
    const who = await ports.whoami(token, eventId);
    if (!who) return { identity: PUBLIC, code: 'TOKEN_EXPIRED' };
    return { identity: { audience: who.audience, signedIn: true, token }, code: 'PASS' };
  } catch {
    // Database down: public answers continue from memory (FM-07); the user is treated as public.
    return { identity: PUBLIC, code: 'DB_UNREACHABLE' };
  }
}
