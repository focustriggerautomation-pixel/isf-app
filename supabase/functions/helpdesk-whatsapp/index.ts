// Edge Function `helpdesk-whatsapp`: Meta's WhatsApp webhook for the AI Help Desk (docs/helpdesk
// HDP-09 section 4). Signature checked over the raw body, every message stored first, 200 at once,
// answers in the background. Public information only, after OTP verification (OS-27, OS-35).
// Without its secrets (no business number yet, HQ-14) every request gets 503 and nothing is stored.
import { createWhatsAppHandler, supabasePorts, whatsappConfigFromEnv } from '../_shared/helpdesk.js';

declare const EdgeRuntime: { waitUntil?: (p: Promise<unknown>) => void } | undefined;

const env = (name: string) => Deno.env.get(name) ?? '';
const whatsapp = await whatsappConfigFromEnv((n) => Deno.env.get(n));

Deno.serve(
  whatsapp
    ? createWhatsAppHandler({
        ports: supabasePorts({
          url: env('SUPABASE_URL'),
          anonKey: env('SUPABASE_ANON_KEY'),
          serviceKey: env('HELPDESK_SERVICE_KEY'),
        }),
        packSecret: env('HELPDESK_PACK_SECRET'),
        production: env('HELPDESK_ENV') === 'production',
        whatsapp,
        background: (work) =>
          typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function'
            ? EdgeRuntime.waitUntil(work)
            : void work,
      })
    : () => new Response(null, { status: 503 }),
);
