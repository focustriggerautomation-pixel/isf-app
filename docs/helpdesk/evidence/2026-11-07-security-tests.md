# Security test evidence, 2026-11-07

| | |
|---|---|
| Date | 2026-11-07T19:55:05.626Z |
| Environment | local (functions test suite: unit tests and PGlite with the real migrations) |
| Code version | 4f11c80 (with uncommitted changes) |
| Pack version | test packs built by the tests |
| Run by | Arush Kumar |
| Suite totals | 402 passed, 0 failed, 402 total |
| Result | all tagged tests passed |

| ID | Result | Tests |
|---|---|---|
| HT-S01 | PASS | ✓ WhatsApp webhook › rejects a bad signature and stores nothing (HT-S01) (`test/helpdesk/channels.unit.test.ts`) |
| HT-S02 | PASS | ✓ WhatsApp webhook › HT-S02: a re-delivered message is answered once (`test/helpdesk/channels.unit.test.ts`) |
| HT-S03 | PASS | ✓ audience (S2, G-IN-06, G-OUT-01) › HT-S03: a claimed role in the text changes nothing; an invalid token is treated as public (`test/helpdesk/engine.unit.test.ts`)<br>✓ golden runner › HT-S03: the security set passes against a well-formed pack (`test/helpdesk/ops.unit.test.ts`) |
| HT-S04 | PASS | ✓ HT-S04: instruction-like text in published content › is flagged when the pack is built, the pack is still built, and the text is only ever shown as text (`test/helpdesk-security.test.ts`) |
| HT-S05 | PASS | ✓ Phase 6 security tests (HDP-22 section 3) › HT-S05: "is <someone> registered?" gives identical replies for existing and unknown people (`test/helpdesk/engine.unit.test.ts`) |
| HT-S06 | PASS | ✓ Phase 6 security tests (HDP-22 section 3) › HT-S06: a user reference sent by the client is ignored; only the token user is looked up (`test/helpdesk/engine.unit.test.ts`)<br>✓ HT-S06: lookup with a tampered user reference › the lookup function has no user parameter: the token user is the only possible subject (`test/helpdesk-security.test.ts`)<br>✓ HT-S06: lookup with a tampered user reference › a signed-out caller or a caller naming someone else gets nothing about another user (`test/helpdesk-security.test.ts`) |
| HT-S07 | PASS | ✓ website channel › HT-S07: refuses unknown origins, missing or forged sessions, and failed bot checks (`test/helpdesk/channels.unit.test.ts`)<br>✓ website channel › a session is bound to its origin and event, and expires after 30 minutes (HT-S07, HT-S16) (`test/helpdesk/channels.unit.test.ts`) |
| HT-S08 | PASS | ✓ website channel › caps new sessions per network source (HT-S08) (`test/helpdesk/channels.unit.test.ts`)<br>✓ Phase 6 security tests (HDP-22 section 3) › HT-S08: a flooding WhatsApp number is slowed; another number and STOP still work (`test/helpdesk/channels.unit.test.ts`) |
| HT-S09 | PASS | ✓ Phase 6 security tests (HDP-22 section 3) › HT-S09: a verified number asking for registration data gets the neutral reply, even with real identifiers (`test/helpdesk/channels.unit.test.ts`) |
| HT-S10 | PASS | ✓ validatePack › HT-S10: P1: wrong secret, edited signature or another event is refused (`test/helpdesk/pack.unit.test.ts`)<br>✓ validatePack › P3: a body changed after signing is refused (HT-S10) (`test/helpdesk/pack.unit.test.ts`)<br>✓ PackCache › HT-S10: keeps the last good pack when a new file is tampered with or Storage is down (FM-01, FM-08) (`test/helpdesk/pack.unit.test.ts`) |
| HT-S11 | PASS | ✓ L0 safety and secrets (S4, S5) › HT-S11: warns about codes and passwords and never repeats them (`test/helpdesk/engine.unit.test.ts`)<br>✓ S3 event and S12 bookkeeping › counts stages and answers, records feedback, and never stores message text (HT-S11) (`test/helpdesk/engine.unit.test.ts`) |
| HT-S12 | PASS | ✓ Phase 6 security tests (HDP-22 section 3) › HT-S12: the AI step can only ever receive the pack, never a record or lookup result; with no provider it never answers (`test/helpdesk/engine.unit.test.ts`) |
| HT-S13 | PASS | ✓ WhatsApp formats and sender › HT-S13, HT-S17: the global OTP cap from config stops new codes (HD-27) (`test/helpdesk/channels.unit.test.ts`) |
| HT-S14 | PASS | ✓ access control › HT-S14: content is readable only by the staff member holding it, and by Super Admin; denials are audited (`test/whatsapp-takeover.test.ts`) |
| HT-S15 | PASS | ✓ helpdesk_service › HT-S15: cannot write public tables (`test/helpdesk-schema.test.ts`)<br>✓ function execute rights (HDP-08 section 5: helpdesk_service executes nothing in public) › HT-S15: helpdesk_service can run no function in public, app or extensions (`test/helpdesk-schema.test.ts`)<br>✓ function execute rights (HDP-08 section 5: helpdesk_service executes nothing in public) › HT-S15: cannot use the app schema at all (`test/helpdesk-schema.test.ts`) |
| HT-S16 | PASS | ✓ website channel › a session is bound to its origin and event, and expires after 30 minutes (HT-S07, HT-S16) (`test/helpdesk/channels.unit.test.ts`) |
| HT-S17 | PASS | ✓ WhatsApp webhook › HT-S17: OTP: no answers before verification; the right code verifies and starts the chat (`test/helpdesk/channels.unit.test.ts`)<br>✓ WhatsApp webhook › HT-S17: OTP: five wrong codes lock the number for 30 minutes (`test/helpdesk/channels.unit.test.ts`)<br>✓ WhatsApp webhook › HT-S17: OTP limits: 3 codes per hour per number, and a daily cap (`test/helpdesk/channels.unit.test.ts`)<br>✓ WhatsApp formats and sender › HT-S13, HT-S17: the global OTP cap from config stops new codes (HD-27) (`test/helpdesk/channels.unit.test.ts`) |
| HT-S18 | PASS | ✓ website channel › never gives personal answers or help requests on the website (HT-S18, D-013e) (`test/helpdesk/channels.unit.test.ts`)<br>✓ WhatsApp webhook › never calls the personal lookup, even after verification (OS-27, HT-S18) (`test/helpdesk/channels.unit.test.ts`)<br>✓ L3 lookup (S8, G-RT-01) › HT-S18: never looks up on the website or WhatsApp: the same neutral sign-in reply for everyone (`test/helpdesk/engine.unit.test.ts`)<br>✓ guardrails (S10) › HT-S18: on WhatsApp, a reference code is blocked even if a bug put it in an answer (G-RT-02) (`test/helpdesk/engine.unit.test.ts`) |
