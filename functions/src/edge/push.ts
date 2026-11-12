import { deliverPending, type PushSender } from '../notifications/push';
import { logError } from '../core/log';
import { secretMatches } from '../core/secrets';

/**
 * POST /functions/v1/push — called by the Database Webhook on
 * notification_outbox inserts (and safe to call any time: it delivers
 * whatever is pending). Requires the `x-push-secret` header.
 */
export function createPushHandler(deps: { secret: string; sender: PushSender }) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return new Response('Use POST.', { status: 405 });
    if (!(await secretMatches(req.headers.get('x-push-secret'), deps.secret))) {
      return new Response('Unauthorized', { status: 401 });
    }
    try {
      const result = await deliverPending(deps.sender);
      return new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } });
    } catch (error) {
      logError('push run failed', { error });
      return new Response('Push failed', { status: 500 });
    }
  };
}
