// Edge Function `import-api`: API-key-protected registration import for a
// future website integration (README "Registration import API").
import postgres from 'npm:postgres@3.4.9';
import { handleImportRequest, postgresDatabase, postgresTypes, setDatabase } from '../_shared/isf.js';

// postgresTypes: json/jsonb parameters are encoded once (see functions/src/edge/postgres.ts).
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2, types: postgresTypes });
setDatabase(postgresDatabase(sql));

// Set with: supabase secrets set IMPORT_API_KEY=<long random value>
const key = Deno.env.get('IMPORT_API_KEY') ?? '';

Deno.serve((req: Request) => handleImportRequest(req, key));
