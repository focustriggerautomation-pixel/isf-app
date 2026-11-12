# 23 · Event-Day Runbook and Incident Playbook

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-23_Event_Day_Runbook.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-23 Event-Day Runbook and Incident Playbook** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; names and phone numbers of the on-call team are added per event (not in this document) |
| Status | **Proposed**. Who operates the Help Desk and holds the switches is **Open** (HQ-17, OQ-42) |

## 1. Roles during the event

| **Role** | **Does** |
|---|---|
| Incident lead | Decides, coordinates, declares start and end of an incident |
| Help Desk on-call | Runs the scan, reads the board, applies modes and rollbacks |
| Backend on-call | Fixes pack delivery and lookup problems |
| Content owner on duty | Fixes wrong or missing answers; urgent publish |
| Communicator | Tells volunteers, desk staff and organisers what users will see |

## 2. Daily checklist (two hours before doors open)

- Run the scan (admin button or helpdesk-ops scan) for the event. All PASS, or each FAIL explained.
- Check the pack version is the one approved last night.
- Check the safety route and support contacts in every enabled language (open the website widget, the app and WhatsApp test number).
- Check the WhatsApp webhook received a test message in the last 10 minutes.
- Check the static fallback page outside Supabase and the app’s bundled fallback show the current contacts.
- Pre-warm: send the top 20 questions through each channel.
- Confirm the on-call team is reachable.
- Check Supabase usage and spend settings for the day.

## 3. Incident playbooks

### P1. “The bot is giving a wrong answer”

- Get the trace ID or the question.
- Find the answer ID from the stage log.
- Content owner fixes and urgent-publishes; or roll back the pack to the previous version (HDP-25).
- Run the golden set.

### P2. “The bot is not answering on WhatsApp”

- Scan: WHATSAPP lines.
- If webhook deliveries stopped: check Meta’s status, the webhook URL and the App Secret.
- If signature failures: App Secret mismatch or attack (FM-09).
- If queue growing: add workers; check send-rate errors.
- Tell users at the desks to use the app or the website meanwhile.

### P3. “Personal questions fail in the app”

- Scan: LOOKUP line.
- Backend on-call fixes; the Help Desk already shows “unavailable” and the human route.

### P4. “Everything is slow”

- Board: which level and stage is slow.
- Check Supabase usage (CPU, connections, Realtime) in the dashboard; raise the compute size if needed (takes effect after a short restart, so prefer doing it before doors open); if lookups are the cause, switch to “predefined only” mode.

### P5. “Help Desk is down”

- App and website show the fallback content automatically.
- Check the Supabase status page and the last deploy; roll back the last function version if it caused the problem; if the whole project is down, follow FM-16 and HDP-30 P-05 (fallbacks, printed numbers, restore plan).

### P6. “Suspected data leak or attack”

- Switch to “contacts only” mode.
- Preserve logs; rotate affected keys.
- Inform the owner and the privacy contact; follow HDP-18 section 8.

### P7. “Safety route missing or wrong”

Treat as critical. Content owner republishes at once; the communicator tells all desks the correct route.

## 4. After every incident

Blameless review within 3 days: what happened, how it was found (time from report to stage code), what fixed it, and what to change. Add a golden test or scan check that would have caught it.
