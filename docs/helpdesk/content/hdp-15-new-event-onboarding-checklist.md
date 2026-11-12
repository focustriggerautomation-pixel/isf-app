# 15 · New Event Onboarding Checklist

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-15_New_Event_Onboarding_Checklist.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-15 New Event Onboarding Checklist (how to set up the Help Desk for the next event)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes. Use for every new event |
| Status | **Proposed** |

## Timeline (counting back from the event start)

### 8 weeks before

- ☐ Create the event in the admin console (draft).
- ☐ Clone the previous event’s pack structure if useful (everything comes back as Draft).
- ☐ Name content owners for each category and the content approver.
- ☐ Decide languages and channels (app, website, WhatsApp) and record them as feature switches.
- ☐ Confirm the registration route for this event (in-app, website import, or an external form link).
- ☐ Estimate attendees and peak times; fill in the capacity profile.

### 6 weeks before

- ☐ Organisers publish support contacts and the urgent-safety route.
- ☐ Write and approve answers for categories 1 to 11, 15, 16, 19, 20.
- ☐ Write per-language disclosure, greeting and templates.
- ☐ Submit any new WhatsApp templates to Meta for each language.
- ☐ Privacy check: anything new collected for this event? Update notices if needed (HDP-18).

### 4 weeks before

- ☐ Build the golden question set for this event (at least 100 questions).
- ☐ Publish the pack to staging; fix all validation errors.
- ☐ Embed the website widget on the event site (staging first); add the site’s origin to the allowed list.
- ☐ Run the golden set; fix content gaps.

### 2 weeks before

- ☐ Confirm the Supabase plan, compute size, Realtime add-on, backups and spend settings for the expected numbers (HDP-10, HDP-30).
- ☐ Load test with this event’s JSON file and capacity profile (HT-L1 to HT-L4, HT-L6) on the staging project.
- ☐ Check the static fallback page outside Supabase and print the help numbers and safety route.
- ☐ Failure drills (HDP-23).
- ☐ Confirm the on-call rota and who holds the switches.
- ☐ Generate the static fallback content and check it on the website and app.

### 1 week before

- ☐ Publish to production; run the scan; run the golden set in production.
- ☐ Owner signs the launch checklist (HDP-26).
- ☐ Change freeze starts (urgent fixes only).

### During the event

- ☐ Event-day runbook (HDP-23).
- ☐ Watch feedback and unmatched counts; publish fixes through the urgent route.

### After the event

- ☐ Switch the pack to Completed, then Archived.
- ☐ Apply retention and deletion rules (HDP-18).
- ☐ Review: top questions, unmatched topics, handovers, incidents; improve the templates for next time.
