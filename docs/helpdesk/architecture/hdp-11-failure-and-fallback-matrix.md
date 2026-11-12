# 11 · Failure and Fallback Matrix

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-11_Failure_and_Fallback_Matrix.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-11 Failure and Fallback Matrix (one backend on Supabase)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | **Proposed** (HD-06). Follows D-016d and D-029c |

## 1. Principle

When something fails, the Help Desk does the safest useful thing, says honestly what is unavailable, and always shows the published safety route and support contacts. No user ever sees a raw error, a blank screen or a technical message (OS-21).

## 2. Matrix

| **ID** | **What fails** | **Detected by** | **What users see** | **Automatic action** | **Who fixes** |
|---|---|---|---|---|---|
| FM-01 | New JSON file fails a check | P1 to P6 | Nothing changes; last good file used | Release rejected; alert | Backend / content owner |
| FM-02 | No new file after a publish | pack_releases ready but not active after 2 minutes; scan | Answers continue with real “as of” times | Activation retried every minute; alert | Backend |
| FM-03 | Lookup function slow or failing | Timeouts; breaker opens | “Your information is unavailable right now”, contacts; public answers continue | Breaker 30 s, then test again | Backend |
| FM-04 | api help-request call fails | Error or timeout | “Your request was not sent”; text kept to retry or copy; contacts shown | Retry with the same operation ID | Backend |
| FM-05 | One Help Desk worker stops (546 resource limit, crash) | Error codes on board | That request gets a safe retry message; others unaffected | Supabase starts new workers; failure row written | Help Desk on-call |
| FM-06 | Help Desk function fails to start (503 boot error) after a deploy | Health ping fails; scan | Website and app show bundled fallback content | Roll back to the previous function version | Help Desk on-call |
| FM-07 | Database unreachable | Scan; counter flush failures | Public answers continue from memory; personal answers and help requests unavailable; WhatsApp messages answered from memory but queue writes fail, so the webhook answers directly when it can and Meta retries the rest | Counters buffered in memory up to a limit; alert | Supabase status; backend on-call |
| FM-08 | Storage unreachable | Pack download fails | Workers keep the file in memory; new workers use the fallback copy bundled in the function | Alert | Supabase status |
| FM-09 | WhatsApp signature failures spike | S1 counters | Nothing for real users | Alert: wrong App Secret or attack | Security owner |
| FM-10 | Meta send errors or rate limits | S12 counters | Replies delayed | Slow down; retry with back-off | Help Desk on-call |
| FM-11 | WhatsApp cost cap reached | Cost counter | “Contacts only” replies | Alert owner | Owner |
| FM-12 | AI provider failing (only if enabled) | Timeout, errors, budget | Baseline answers, no error shown | Skip AI; breaker | Help Desk on-call |
| FM-13 | Golden questions fail in production | Scheduled run | May be none | Alert; safety or refusal failure switches to “predefined only” mode | Help Desk on-call and content owner |
| FM-14 | Overload or connection limits | Latency, 546/504 rates, connection errors | Slower replies; lower-priority work shed | Shed in order (section 3) | On-call; raise compute size |
| FM-15 | Wrong content published | Feedback, staff report | Wrong answer until fixed | Re-activate the previous file version (under 1 minute) | Content owner |
| FM-16 | **Whole Supabase project unavailable** | External probe | App: bundled fallback (safety route, contacts, top FAQs, “last updated”); website: static help page hosted outside Supabase; WhatsApp: no replies until back (Meta retries for up to 7 days); posters and badges carry the help numbers | Alert all on-call; communicator tells desks | Supabase status; owner |
| FM-17 | Project paused or quota exceeded | Probe; Supabase billing alerts | As FM-16 | Pro plan (no inactivity pause); spend cap settings reviewed before the event | Owner |

## 3. Shedding order under overload (kept longest first)

- Safety route and published contacts
- Predefined answers (L1)
- Content search (L2)
- Personal lookups (L3)
- Help-request preview and submit
- Counters and feedback
- AI step (if enabled)

## 4. Modes

| **Mode** | **Meaning** | **Who switches** |
|---|---|---|
| Normal | All enabled levels | Automatic |
| Predefined only | L0, L1, L5 and contacts | On-call (protected setting, logged) or automatic on a failed safety test |
| Contacts only | Safety route and contacts only | On-call; automatic at the WhatsApp cost cap |
| Fallback | Static content only | Automatic when the function or project is unreachable |

## 5. Static fallback content (HD-20)

Built by the pack builder with every release: event name, safety route, support contacts, top 10 public answers with “as of” times. Three copies:

- **Inside the app** (refreshed with each file; ISFApp’s offline cache).
- **Static help page outside Supabase** (for example GitHub Pages or the website host), refreshed by a scheduled GitHub Action every 15 minutes from the public fallback JSON; if Supabase is down, the last copy stays online.
- **Printed:** help numbers and safety route on badges, posters and the desk.
