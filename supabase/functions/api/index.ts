// Edge Function `api`: every privileged or multi-step operation, by name.
// The logic lives in functions/src (tested with Node); `npm run build -w functions`
// bundles it into ../_shared/isf.js before deploying.
import postgres from 'npm:postgres@3.4.9';
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import {
  createApiHandler,
  postgresDatabase,
  postgresTypes,
  setAuthAdmin,
  setDatabase,
  setHelpdeskPackConfig,
  setStorageAdmin,
  setWhatsAppKey,
  supabaseAuthAdmin,
  supabasePackStore,
  supabaseStorageAdmin,
} from '../_shared/isf.js';

// Injected by Supabase into every Edge Function; never shipped to the app.
// postgresTypes: json/jsonb parameters are encoded once (see functions/src/edge/postgres.ts).
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, types: postgresTypes });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

setDatabase(postgresDatabase(sql));
setAuthAdmin(supabaseAuthAdmin(admin.auth.admin));
// Account deletion removes evidence photos through the Storage API (SQL deletes are refused).
setStorageAdmin(supabaseStorageAdmin(admin.storage));

// AI Help Desk packs (HDP-06). Without HELPDESK_PACK_SECRET publishing still works; each build
// is recorded as PACK_NOT_CONFIGURED in helpdesk.failures instead.
const packSecret = Deno.env.get('HELPDESK_PACK_SECRET');
setHelpdeskPackConfig(
  packSecret
    ? {
        store: supabasePackStore(admin.storage),
        secret: packSecret,
        production: Deno.env.get('HELPDESK_ENV') === 'production',
      }
    : null,
);

// WhatsApp staff takeover (HR-H-04): the same HELPDESK_WA_KEY as the Help Desk, to read and write
// the encrypted conversation. Without it the takeover operations refuse to run.
await setWhatsAppKey(Deno.env.get('HELPDESK_WA_KEY') ?? null);

Deno.serve(
  createApiHandler({
    // Auth verifies the access token (signature, expiry, revoked or banned user).
    verifyToken: async (jwt: string) => {
      const { data, error } = await admin.auth.getUser(jwt);
      return error ? null : (data.user?.id ?? null);
    },
  }),
);
