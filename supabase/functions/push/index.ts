// Edge Function `push`: delivers pending notification_outbox items through
// Expo's free push service. Called by a Database Webhook on outbox inserts.
import postgres from 'npm:postgres@3.4.9';
import { createPushHandler, expoPushSender, postgresDatabase, postgresTypes, setDatabase } from '../_shared/isf.js';

// postgresTypes: json/jsonb parameters are encoded once (see functions/src/edge/postgres.ts).
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2, types: postgresTypes });
setDatabase(postgresDatabase(sql));

Deno.serve(
  createPushHandler({
    // Set with: supabase secrets set PUSH_WEBHOOK_SECRET=<long random value>
    secret: Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '',
    // Optional: only needed if "enhanced push security" is enabled on the Expo account.
    sender: expoPushSender(Deno.env.get('EXPO_ACCESS_TOKEN') ?? undefined),
  }),
);
