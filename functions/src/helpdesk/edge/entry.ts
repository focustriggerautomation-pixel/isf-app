/**
 * The Help Desk bundle (HD-15): built by build.mjs into supabase/functions/_shared/helpdesk.js,
 * separate from ISFApp's isf.js. Only the pack schema from packages/shared is included.
 */
export { createHelpdeskHandler, createOpsHandler, createWhatsAppHandler } from './handlers';
export { supabasePorts } from './supabaseApi';
export { appOriginsFromEnv, fallbackPackFromEnv, websiteConfigFromEnv, whatsappConfigFromEnv } from './config';
export { turnstileBotCheck } from '../adapters/website';
export { graphClient } from '../adapters/whatsapp/meta';
export { importKey } from '../adapters/whatsapp/secure';
