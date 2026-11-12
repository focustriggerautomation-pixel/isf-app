# Manual testing checklist

Run this before each release, on at least one Android phone and one iPhone
(development or preview build — push notifications do not work in Expo Go).
Automated coverage is listed in [permissions.md](permissions.md#security-test-coverage-135-17);
this checklist covers what only a person with a device can confirm.

## Setup

1. Start a clean backend: `npm run db:start` (local Supabase, needs Docker)
   or use the **dev** Supabase project; apply the migrations, deploy the
   functions and run `npm run seed` (see the README).
2. Point the app at it (`apps/mobile/.env`, use your computer's LAN IP on a
   physical device) and install a development build.
3. Test logins (password `Jathara@2026`):

| Role | E-mail | Seeded scope |
| --- | --- | --- |
| Visitor | `visitor@demo.isf.local` | approved registration, volunteer assigned, one help request |
| Volunteer | `volunteer@demo.isf.local` | Food & Facilities; 2 tasks, 1 shift |
| Faculty Coordinator | `faculty@demo.isf.local` | supervises Food & Facilities, Registration & Helpdesk |
| Registration Desk | `desk@demo.isf.local` | Registration & Helpdesk, may assign volunteers |
| Team Lead | `lead@demo.isf.local` | leads Food & Facilities, may approve tasks |
| Super Admin | `super-admin@demo.isf.local` | everything |

Record the build, device, OS version and backend for every run. Mark each
line ✅ / ❌ and file a bug for every ❌ with the steps, the account and a
screenshot.

## Every role

- [ ] Signing in lands on that role's own tabs; no other role's tabs appear.
- [ ] Typing another role's route in a deep link (e.g. `isfjathara:///dashboard`
      as a volunteer) does not open it.
- [ ] Schedule shows **TENTATIVE** labels and all times in **IST**, also with
      the phone set to another time zone (e.g. London).
- [ ] Announcements show only those addressed to the role.
- [ ] Profile: edit name and phone; the change survives an app restart.
- [ ] Sign out, then back in: no data from the previous account is visible.
- [ ] The app opens in the light palette even when the phone is in dark mode;
      Profile → Appearance switches to Dark or Match phone at once and the
      choice survives a restart.
- [ ] Dark mode, large text (200 %) and a screen reader (TalkBack/VoiceOver):
      every button is announced with a meaningful label and reachable.
- [ ] Airplane mode on a list screen: cached data stays visible with a
      "Last updated …" banner; pull to refresh shows a clear offline message.

## Visitor

- [ ] Home shows the registration as **Approved** with the assigned volunteer
      and a call button.
- [ ] **Pass** shows the QR code and reference code. With airplane mode on and
      after an app restart, the pass still opens.
- [ ] **Help → Request help**: the request appears as *Open*; the assigned
      volunteer receives a notification.
- [ ] Register a fresh account (*Create account*), fill the registration form,
      submit: status **Submitted**, a reference code is shown.
- [ ] Edit arrival details on that registration; status does not change.
- [ ] Cancel the registration (asks for a reason); status **Cancelled**.
- [ ] **I registered on the website**: with a reference code from a CSV import
      (see Super Admin) and an account whose verified e-mail matches, linking
      succeeds; with a different e-mail it is refused.

## Volunteer

- [ ] **Tasks** shows *Set up refreshment counters* and *Plan drinking water
      refill rounds*; tasks of other teams are not visible.
- [ ] *Plan drinking water refill rounds*: **Acknowledge**, then **Start**.
- [ ] *Set up refreshment counters*: **Start**, attach a photo, **Submit for
      review** with a note. Status **Submitted for review**; the faculty
      coordinator is notified. The task is **not** shown as completed.
- [ ] **Report blocker** with a reason: lead and faculty are notified.
- [ ] Offline: airplane mode, start a task → *Saved — waiting to sync* (never
      *done*); reconnect → it syncs once, and the history shows one entry.
- [ ] **Shifts**: *Breakfast service* is listed; self check-in is refused until
      one hour before the start.
- [ ] **Visitors**: the assigned test visitor is listed with their phone; the
      help request can be acknowledged and resolved with a note.

## Faculty Coordinator

- [ ] **Teams** shows Food & Facilities and Registration & Helpdesk with
      open / review / blocked / overdue counts.
- [ ] **Reviews**: approve the submitted task → **Completed**; the volunteer
      is notified. Request changes on another → back to *In progress* with the
      note visible to the volunteer.
- [ ] **Escalations**: a request escalated by a lead appears; resolve it.
- [ ] Tasks of teams they do not supervise (e.g. Programme) are not visible.

## Registration Desk

- [ ] **Scan** the test visitor's QR on a second phone: **Checked in** with
      name, category and last 4 phone digits only.
- [ ] Scan the same QR again: **Already checked in** with the original time —
      no second check-in.
- [ ] Scan a QR that is not a pass (any other QR code): a clear "not
      recognised" message.
- [ ] **Search** "Sample Visitor": results show minimal data; check in
      *Sample Visitor Two* manually.
- [ ] A registration that is *Under review* (*Sample Visitor Four*) cannot be
      checked in; the reason is explained.
- [ ] Assign a volunteer to *Sample Visitor Two*, then reassign with a reason:
      the visitor sees the new volunteer; history keeps both.
- [ ] **Helpdesk** lists requests from visitors without a volunteer.
- [ ] Airplane mode: scanning shows that a connection is required (check-in is
      never queued).

## Team Lead

- [ ] **Team** shows members with roles (the coordinator is labelled *Faculty
      Coordinator*) and open team requests.
- [ ] **Tasks → New task** for Food & Facilities: assign the volunteer,
      publish; the volunteer is notified. Tasks of other teams cannot be
      created.
- [ ] Approve a submitted task of their own team (lead has *approve tasks*);
      the same is refused for another team.
- [ ] **Shifts → New shift**; mark the volunteer *Present* and another
      *Absent*.
- [ ] Raise a **staffing** request: Management and the team's faculty
      coordinator are notified.

## Super Admin

- [ ] **Dashboard** figures match the seeded data; each figure shows its
      definition; pull to refresh updates the time.
- [ ] **People → Invite** a new volunteer with a team; they set a password via
      *Forgot password* and land on volunteer tabs.
- [ ] Change that person's role to *Team Lead* with a reason: they are moved
      to lead tabs after refreshing; the other Super Admin is notified; the
      change is in **Audit history**.
- [ ] Suspend them: their next action fails immediately; reactivate.
- [ ] Changing or suspending **your own** account is not offered.
- [ ] **More → Teams → Food & Facilities**: replace the faculty coordinator
      with a reason; open tasks move to the new coordinator; history keeps
      the old assignment.
- [ ] **Content → Schedule**: create a session outside 17–20 Dec → refused;
      inside → publish; a visitor sees it within seconds. Edit its venue and
      publish again: every user gets a *Schedule updated* push. Withdraw it
      with a reason: it disappears for visitors.
- [ ] A draft is never visible on a visitor's phone.
- [ ] **Content → Announcements**: publish an *Important* one to visitors only:
      visitors get a push with generic text; volunteers do not see it.
- [ ] **Content → Venues / FAQs / Event info**: hide/unhide a FAQ; edit
      helpdesk contacts; the visitor's Info screen updates.
- [ ] **More → Registrations → Import CSV** with
      [samples/registrations-import-sample.csv](samples/registrations-import-sample.csv):
      3 created. Import it again: 3 unchanged, no duplicates.
- [ ] Approve a registration, then import a row cancelling it: the app keeps
      *Approved*, flags a conflict and alerts Super Admins.
- [ ] Reverse a check-in with a reason; the desk can check the visitor in
      again.
- [ ] **Reports & exports**: the registration list has no e-mail or phone
      columns; the travel list asks for a reason; both appear under *Recent
      exports* and in the audit log. Open the registration list in a
      spreadsheet: *=Sample Attendee Gamma* (from the sample CSV) is shown as
      text, not run as a formula.
- [ ] **Audit history** filters by Accounts, Schedule, Exports.

## Jury evaluation

- [ ] Super Admin: More → Jury evaluation → New round; add criteria (try
      weights over 100 % — refused; *Open scoring* stays disabled until they
      add up to 100 %), add startups by hand and from approved registrations
      (two founders of one organisation become one startup), pick the panel.
- [ ] Invite a Jury Member under People; they see an empty Evaluate tab until
      the round is opened, then a notification and the round.
- [ ] Juror: tap marks, watch the total; Submit is refused until every
      criterion is marked; Save draft keeps partial marks; after Submit the
      next startup opens and the evaluation is read-only.
- [ ] Juror: declare a conflict on one startup; it drops out of their list
      and shows as "Conflict declared" on the leaderboard.
- [ ] A second juror cannot see the first juror's marks; a lead, volunteer
      or visitor sees no jury data at all.
- [ ] Super Admin: leaderboard averages and ranks, juror progress, reopen
      an evaluation (the juror is notified), close scoring (jurors can no
      longer save), Export CSV opens in a spreadsheet with each juror's total.

## Notifications

- [ ] Push notifications never contain names, reasons, phone numbers or task
      text — only a generic line; tapping opens the app.
- [ ] With notifications turned off in Profile, the inbox still receives the
      item but no push arrives.
- [ ] After a reinstall the device registers again and receives pushes.
- [ ] With the app open, a new notification appears in the inbox within a few
      seconds without pulling to refresh (Realtime).

## Sign-up and passwords

- [ ] Create a visitor account with a real inbox: the app asks for the 6-digit
      code, the e-mail shows the code (not a link), and entering it signs in.
- [ ] *Forgot password* sends a 6-digit code; entering it with a new password
      signs in, and the old password no longer works.
- [ ] A wrong or expired code shows "This code is wrong or has expired".

## Release sign-off

- [ ] CI is green on the release commit (lint, types, unit, database/RLS
      tests, migrations on the Supabase stack, functions bundle, app bundle).
- [ ] Migrations and Edge Functions deployed to the **dev** project and this
      checklist passed there.
- [ ] Production: migrations applied, functions deployed, `IMPORT_API_KEY` and
      `PUSH_WEBHOOK_SECRET` set, the push Database Webhook created, e-mail
      templates and custom SMTP configured, first Super Admin bootstrapped,
      no test accounts present.
