// Edge Function `helpdesk-ops`: health (public, minimal), and scan / activate / flush, which need
// the x-helpdesk-ops-secret header (HELPDESK_OPS_SECRET). Activation is called by the database
// trigger on new releases and by pg_cron every minute (docs/helpdesk HDP-06 section 3).
import { createOpsHandler, supabasePorts, whatsappConfigFromEnv } from '../_shared/helpdesk.js';

const env = (name: string) => Deno.env.get(name) ?? '';

Deno.serve(
  createOpsHandler({
    ports: supabasePorts({
      url: env('SUPABASE_URL'),
      anonKey: env('SUPABASE_ANON_KEY'),
      serviceKey: env('HELPDESK_SERVICE_KEY'),
    }),
    packSecret: env('HELPDESK_PACK_SECRET'),
    production: env('HELPDESK_ENV') === 'production',
    opsSecret: env('HELPDESK_OPS_SECRET'),
    // Access token of a synthetic app user for the scan's LOOKUP line; never a real person.
    syntheticUserToken: Deno.env.get('HELPDESK_SCAN_USER_TOKEN') ?? null,
    // WhatsApp sender and sweeper (actions send, sweep); closed until the number exists (HQ-14).
    whatsapp: await whatsappConfigFromEnv((n) => Deno.env.get(n)),
  }),
);
