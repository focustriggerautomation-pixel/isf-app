/**
 * AI Help Desk calls: POST /functions/v1/helpdesk with the user's access token (HDP-09 section 2).
 * The Help Desk verifies the token itself and decides what this user may be told. Every failure
 * becomes a safe reply with a trace ID the user can quote to the help desk (OS-21).
 */
import { appEnv } from '@/lib/env';
import { newOperationId } from '@/lib/ids';
import { getSupabase } from '@/lib/supabase';
import type { HelpdeskAction, HelpdeskReply } from './models';

const TIMEOUT_MS = 15_000;

export const errorReply = (traceId: string, text: string): HelpdeskReply => ({
  traceId,
  outcome: 'error',
  text,
  safety: null,
  secretWarning: null,
  answerId: null,
  source: null,
  choices: [],
  suggestions: [],
  handover: { available: false, suggested: false },
  handoverText: null,
});

export const helpdeskRepository = {
  newOperationId,

  /** `eventId`: the event the user sees (R-07), from the event information the app has loaded. */
  async send(action: HelpdeskAction, eventId: string): Promise<HelpdeskReply> {
    const traceId = newOperationId();
    const { data: auth } = await getSupabase().auth.getSession();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${appEnv.supabaseUrl}/functions/v1/helpdesk`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          apikey: appEnv.supabaseAnonKey,
          'x-trace-id': traceId,
          ...(auth.session?.access_token ? { authorization: `Bearer ${auth.session.access_token}` } : {}),
        },
        body: JSON.stringify({ ...action, eventId }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => null)) as Partial<HelpdeskReply> | null;
      if (body && typeof body.text === 'string' && typeof body.outcome === 'string') {
        return { ...errorReply(body.traceId ?? traceId, body.text), ...body } as HelpdeskReply;
      }
      return errorReply(traceId, 'The help desk is not available right now. Please try again shortly.');
    } catch {
      return errorReply(
        traceId,
        controller.signal.aborted
          ? 'The help desk took too long to answer. Please try again.'
          : 'Could not reach the help desk. Check your connection and try again.',
      );
    } finally {
      clearTimeout(timer);
    }
  },
};
