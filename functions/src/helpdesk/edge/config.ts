/**
 * Channel configuration from Edge Function secrets. A channel whose secrets are missing stays closed
 * (fail closed): no website path without the session secret and Turnstile; no WhatsApp without
 * Meta's secrets and the Help Desk's own keys.
 */
import { turnstileBotCheck } from '../adapters/website';
import { graphClient } from '../adapters/whatsapp/meta';
import { OTP_RULES } from '../adapters/whatsapp/otp';
import { importKey } from '../adapters/whatsapp/secure';
import type { WhatsAppConfig } from '../adapters/whatsapp/worker';
import type { FallbackPackReader } from '../pack/cache';
import type { WebsiteConfig } from './handlers';

type Env = (name: string) => string | undefined;

/** Comma-separated exact origins (scheme, host, port); anything else, wildcards included, is dropped. */
const origins = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => /^https?:\/\/[^/\s*]+$/.test(o));

/** HELPDESK_APP_ORIGINS: the app's web build (HQ-30). Empty means native app requests only. */
export const appOriginsFromEnv = (env: Env): string[] => origins(env('HELPDESK_APP_ORIGINS'));

const positiveInt = (value: string | undefined, fallback: number) =>
  value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : fallback;

/** HELPDESK_ALLOWED_ORIGINS (comma-separated exact origins), HELPDESK_SESSION_SECRET, TURNSTILE_SECRET. */
export function websiteConfigFromEnv(env: Env): WebsiteConfig | undefined {
  const allowed = origins(env('HELPDESK_ALLOWED_ORIGINS'));
  const sessionSecret = env('HELPDESK_SESSION_SECRET') ?? '';
  const turnstile = env('TURNSTILE_SECRET') ?? '';
  if (!allowed.length || sessionSecret.length < 32 || !turnstile) return undefined;
  return { allowedOrigins: allowed, sessionSecret, botCheck: turnstileBotCheck(turnstile) };
}

/**
 * WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
 * WHATSAPP_OTP_TEMPLATE (and WHATSAPP_OTP_LANGUAGE, WHATSAPP_GRAPH_VERSION), HELPDESK_NUMBER_SECRET,
 * HELPDESK_WA_KEY (base64, 32 bytes); optional HELPDESK_WA_EVENT_ID (pins one event), and WHATSAPP_OTP_MAX_PER_DAY and
 * WHATSAPP_OTP_MAX_GLOBAL_PER_HOUR (HD-27).
 */
export async function whatsappConfigFromEnv(env: Env): Promise<WhatsAppConfig | undefined> {
  const need = [
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_VERIFY_TOKEN',
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_OTP_TEMPLATE',
    'HELPDESK_NUMBER_SECRET',
    'HELPDESK_WA_KEY',
  ];
  if (need.some((n) => !env(n))) return undefined;
  return {
    appSecret: env('WHATSAPP_APP_SECRET')!,
    verifyToken: env('WHATSAPP_VERIFY_TOKEN')!,
    numberSecret: env('HELPDESK_NUMBER_SECRET')!,
    key: await importKey(env('HELPDESK_WA_KEY')!),
    graph: graphClient({
      accessToken: env('WHATSAPP_ACCESS_TOKEN')!,
      phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID')!,
      version: env('WHATSAPP_GRAPH_VERSION') ?? 'v23.0',
    }),
    otpTemplate: { name: env('WHATSAPP_OTP_TEMPLATE')!, language: env('WHATSAPP_OTP_LANGUAGE') ?? 'en' },
    // Optional: empty follows the current event (R-07).
    eventId: env('HELPDESK_WA_EVENT_ID') ?? '',
    // HD-27 (approved 7 Nov 2026): initial limits 6 and 500, configurable without a code change.
    otpLimits: {
      perNumberPerDay: positiveInt(env('WHATSAPP_OTP_MAX_PER_DAY'), OTP_RULES.maxSendsPerDay),
      globalPerHour: positiveInt(env('WHATSAPP_OTP_MAX_GLOBAL_PER_HOUR'), OTP_RULES.maxGlobalSendsPerHour),
    },
  };
}

/**
 * HELPDESK_FALLBACK_PACK_URL (HT-O04): where the static fallback build publishes the public-only
 * pack copies, `<url>/<eventId>.json`. https only (http for a local host). Empty or invalid means no
 * fallback: a new worker without the database answers nothing, as before.
 */
export function fallbackPackFromEnv(env: Env, fetcher: typeof fetch = fetch): FallbackPackReader | undefined {
  const base = (env('HELPDESK_FALLBACK_PACK_URL') ?? '').trim().replace(/\/+$/, '');
  if (!/^(https:\/\/[^\s/]+|http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)(:\d+)?)(\/\S*)?$/.test(base)) {
    return undefined;
  }
  return async (eventId) => {
    const res = await fetcher(`${base}/${encodeURIComponent(eventId)}.json`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`fallback pack: ${res.status}`);
    return res.text();
  };
}
