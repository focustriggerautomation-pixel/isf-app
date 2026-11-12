# AI Help Desk module

The isolated Help Desk inside ISFApp's one backend (docs/helpdesk HDP-05, HD-04, HD-15). It has its
own bundle (`supabase/functions/_shared/helpdesk.js`), its own Edge Functions (`helpdesk`,
`helpdesk-ops`), its own `helpdesk` schema and role, and reaches the rest of ISFApp only through:

1. the JSON pack file built by `functions/src/content/helpdeskPack.ts`: written to Storage
   (`helpdesk-packs`, canonical) and, byte-identical, to `helpdesk.pack_files`, which is the copy read
   here (Supabase Storage cannot act as the `helpdesk_service` role; a failed read is still reported
   as STORAGE_UNREACHABLE),
2. `helpdesk_api.whoami()` and `helpdesk_api.lookup()` with the user's own token,
3. the `api` operation `createAssistanceRequest` with the user's own token.

A test (`edge.unit.test.ts`) fails if code here imports anything except its own files, the shared
pack schema (`@isf/shared/src/helpdesk/pack`), the running-mode contract
(`@isf/shared/src/helpdesk/modes`, HDP-11 section 4) and zod.

## Fault audit (HDP-24)

Take the trace ID, read the stage code in `helpdesk.failures`, open only that folder:

| Stage | Folder                                                     | Side                                       |
| ----- | ---------------------------------------------------------- | ------------------------------------------ |
| S1    | `adapters/app/`, `adapters/website/`, `adapters/whatsapp/` | Help Desk                                  |
| S2    | `engine/s02-identity/`                                     | Help Desk (whoami is backend)              |
| S3    | `engine/s03-event/`                                        | Help Desk                                  |
| S4    | `engine/s04-safety/`                                       | Help Desk; SAFETY_ROUTE_MISSING is content |
| S5    | `engine/s05-secrets/`                                      | Help Desk                                  |
| S6    | `engine/s06-matcher/`                                      | Help Desk or content                       |
| S7    | `engine/s07-search/`                                       | Help Desk or content                       |
| S8    | `engine/s08-lookup/`                                       | Backend (lookup function)                  |
| S9    | `engine/s09-ai/`                                           | Off (CF-01)                                |
| S10   | `engine/s10-guard/`                                        | Help Desk                                  |
| S11   | `engine/s11-handover/`                                     | Backend (api) when HELPREQ_FAILED          |
| S12   | `engine/s12-delivery/`, `engine/pipeline.ts`               | Help Desk                                  |
| P1-P7 | `pack/`, `ops/activate.ts`                                 | Backend (builder, secret) or content       |
| PL    | `edge/`, `ops/counters.ts`                                 | Platform                                   |

Stages never call each other; `engine/pipeline.ts` is the only place that sequences them.
Reproduce a fault with the golden runner (`ops/golden.ts`) against the same pack version.

## Configuration (Edge Function secrets)

`HELPDESK_PACK_SECRET` (same value as the builder), `HELPDESK_SERVICE_KEY` (JWT with role
`helpdesk_service`, see `scripts/helpdesk-service-key.ts`), `HELPDESK_OPS_SECRET`, `HELPDESK_ENV`
(`production` on the event project), optional `HELPDESK_SCAN_USER_TOKEN` (synthetic user only).
Optional `HELPDESK_FALLBACK_PACK_URL` (HT-O04): the static host's `pack` folder (for example
`https://<owner>.github.io/<repo>/pack`). A worker that holds no pack and cannot reach the database
loads `<url>/<eventId>.json`, the signed public-only copy of the active pack, and answers public
questions from it until the database is back (`pack/cache.ts`, code `PACK_FALLBACK_IN_USE`).
