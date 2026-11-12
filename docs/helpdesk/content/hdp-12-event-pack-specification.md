# 12 · Event Pack Specification

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-12_Event_Pack_Specification.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-12 Event Pack Specification (what makes the Help Desk work for one event)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes. This is the main customisation document (OS-02, OS-15) |
| Status | **Proposed**. The technical format is in HDP-06; this document explains it for organisers and content teams |

## 1. Idea

The Help Desk engine is the same for every event. What changes per event is the **event pack**: everything the Help Desk needs to know and how it should behave for that event. Startup Jathara 2026 is the first pack. The next event gets its own pack. Content is written and approved in ISFApp’s admin area; on every publish, ISFApp’s pack builder writes a new versioned JSON file to Supabase Storage, and the Help Desk checks and activates it (HDP-06).

## 2. What goes into an event pack

| **Part** | **Who fills it** | **Examples** | **Can a content editor change it?** |
|---|---|---|---|
| Event basics | Event admin | Name, edition, timezone, languages, website URL, registration link | Yes, with approval |
| Assistant identity | Event admin | Display name, greeting, disclosure text per language | Yes, with approval (disclosure must stay truthful, D-017c) |
| Contacts and safety | Organisers | Support contacts, hours as published, urgent-safety route, emergency guidance | Yes, with approval; **required before launch** |
| Predefined Q&A | Content owners per category | Questions, variants, answers per language, audience, status, validity | Yes, with approval |
| Articles | Content owners | Rules, travel guide, food plan, FAQs | Yes, with approval |
| Schedule and venues | Programme team | Sessions, times, venues, map links | Yes, with approval |
| Quick prompts | Content owners | Suggested questions per audience | Yes |
| Synonyms | Content owners | Local words and spellings mapped to intents | Yes |
| Templates | Content owner for templates | Refusal, “not published yet”, “sign in”, handover wording per language | Yes, with approval |
| Feature switches | Event admin | Website on, WhatsApp on, help requests on, personal lookups on app, languages | Event admin only |
| Protected settings | Security administrator plus a second approver | Failed-match threshold, slowing, rate limits, AI switch | **No.** Approval route only (D-015a(5) **[C]**) |
| Capacity profile | Event admin with the tech lead | Expected attendees, peak times, WhatsApp cost cap | Event admin |

## 3. Rules every pack must meet before it can go live

- Every item has an owner role, an audience and a status. No drafts.
- Time-sensitive items have a real “updated at” time and, where set, a “valid until” date.
- At least one published support route and one published urgent-safety route exist (D-013e, D-015f **[C]**).
- Every enabled language has approved text for the safety route, contacts, disclosure and templates.
- The event’s golden questions pass (HDP-22).
- The pack is signed by the backend; protected settings are signed separately.

## 4. Lifecycle

| **Stage** | **Meaning** |
|---|---|
| Draft | Being written in the admin console; never sent to the Help Desk |
| Published | Approved; sent to the Help Desk; validated; activated |
| Live | Event is running; change freeze except urgent fixes (D-029f **[P]**) |
| Completed | Event over; Help Desk answers “this event has ended” plus any approved post-event information |
| Archived | Read-only; Help Desk stops answering for it; pack kept for audit per retention |

## 5. Cloning for the next event

The admin console can copy a pack’s structure, templates, synonyms and question list to a new event (FRS FR-2.7), with every copied item set back to **Draft** and “needs review”, and with no people, registrations or contacts copied. Dates and facts must be re-entered and re-approved.

## 6. Startup Jathara 2026 pack status

Structure only. No content has been supplied or approved; owners are unresolved (OQ-25 **[B]**). See HDP-14.
