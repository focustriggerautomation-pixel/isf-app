/**
 * S11 handover (HDP-06 section 9, D-015e). Signed-in app users can send a help request to ISFApp's
 * existing routing (assigned volunteer, else the Registration & Helpdesk team). Two steps: a
 * preview, then a confirmed send with a retry-safe operation ID. "Sent" is said only after the api
 * confirms. The only write the Help Desk ever causes (G-RT-03).
 */
import type { Channel, HelpdeskPorts, Identity, LoadedPack } from '../../types';

/** Whether the human route through a help request is open for this caller and channel. */
export function handoverAvailable(pack: LoadedPack, channel: Channel, identity: Identity): boolean {
  return (
    channel === 'app' &&
    identity.signedIn &&
    !!identity.token &&
    pack.body.features.helpRequestsEnabled &&
    pack.body.handover.helpRequests.app
  );
}

export type HandoverResult = { kind: 'sent'; requestId: string } | { kind: 'failed'; code: 'HELPREQ_FAILED' };

export async function sendHelpRequest(
  ports: Pick<HelpdeskPorts, 'createHelpRequest'>,
  token: string,
  input: { operationId: string; description: string; traceId: string },
): Promise<HandoverResult> {
  try {
    const { requestId } = await ports.createHelpRequest(token, input);
    return { kind: 'sent', requestId };
  } catch {
    return { kind: 'failed', code: 'HELPREQ_FAILED' };
  }
}
