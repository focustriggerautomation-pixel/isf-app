// Edge Function `helpdesk`: the AI Help Desk for the app (docs/helpdesk HDP-05, HDP-09).
// The logic lives in functions/src/helpdesk (tested with Node); `npm run build:functions`
// bundles it into ../_shared/helpdesk.js, separate from ISFApp's isf.js.
import {
  appOriginsFromEnv,
  createHelpdeskHandler,
  fallbackPackFromEnv,
  supabasePorts,
  websiteConfigFromEnv,
} from '../_shared/helpdesk.js';

declare const EdgeRuntime: { waitUntil?: (p: Promise<unknown>) => void } | undefined;

const env = (name: string) => Deno.env.get(name) ?? '';

Deno.serve(
  createHelpdeskHandler({
    // Data API only (HD-18); helpdesk.* (pack copies, counters) with the scoped helpdesk_service key.
    ports: supabasePorts({
      url: env('SUPABASE_URL'),
      anonKey: env('SUPABASE_ANON_KEY'),
      serviceKey: env('HELPDESK_SERVICE_KEY'),
    }),
    packSecret: env('HELPDESK_PACK_SECRET'),
    production: env('HELPDESK_ENV') === 'production',
    // Website (hosted help page, HQ-15): closed unless its origins and secrets are set.
    website: websiteConfigFromEnv((n) => Deno.env.get(n)),
    // The app's web build (HQ-30): app channel with the user's token, CORS for these origins only.
    appOrigins: appOriginsFromEnv((n) => Deno.env.get(n)),
    // HT-O04: a new worker that cannot reach the database answers public questions from this copy.
    fallbackPack: fallbackPackFromEnv((n) => Deno.env.get(n)),
    // waitUntil is missing in some runtime modes; then the flush simply runs on (its errors are caught).
    background: (work) =>
      typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function'
        ? EdgeRuntime.waitUntil(work)
        : void work,
  }),
);
