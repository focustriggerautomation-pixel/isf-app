# Launch fixes, 24 November 2026

Fixes from the pre-deployment check, what each one needs to go live, and what is still open.
The live project is `ftbakkgugnhzjesvivgy` (isf-app).

## Fixed in code

| Problem | Cause | Fix | Goes live with |
| --- | --- | --- | --- |
| "New task" fails with "Team not found" | `public.teams` was empty on the live project: only the development seed created teams, and it refuses production | Super Admin → More → Teams → **Import teams (CSV)** (`importTeamsCsv`, owner decision 24 Nov 2026 instead of a migration): creates the eight teams and places members, leads and coordinators; "Download template" gives a file that creates all eight as it is | Redeploying the `api` function and the new app build |
| In-app account deletion fails for every user | Hosted Supabase refuses SQL deletes on `storage.objects` (trigger `protect_delete`); the deletion ran one inside its transaction | Evidence photos are removed through the Storage API (`StorageAdmin`), which also deletes the files; the test database now has the same trigger | Redeploying the `api` function |
| Sign-up and password reset refused by Auth after the form accepted the password | The live project requires lower- and upper-case letters, a digit and a symbol; the app only checked the length | Shared rule `PASSWORD_RULE_HINT` in `packages/shared/src/schemas/auth.ts`; hints and the error say what is needed; `supabase/config.toml` matches | New app build |
| No way to see a typed password | | Eye button on every password field (`TextField`) | New app build |
| Desk staff's shift and task notifications open a missing screen | Targets `/(desk)/shifts` and `/(desk)/task/…` did not exist | Shift notifications open "My shifts"; desk task route added; other roles never get a dead link (`inboxTarget.ts`, tested per role) | New app build |
| Privacy policy button opens a 404 | `startupjathara.com/privacy.html` does not exist | The app shows its full policy in-app; the online link appears only when `EXPO_PUBLIC_PRIVACY_POLICY_URL` is set | New app build |
| Privacy contact cannot receive mail | `startupjathara.com` has no MX records | `focustriggerautomation@gmail.com` (owner decision) in the app, the static pages and these documents | New app build, static site |
| Wrong organisation and invented facts | "India Skills Focus", `isf.org.in` (Indian Staffing Federation), and a static site build that made up event dates, an assembly point and helpline numbers when nothing was published | International Startup Foundation (ISF) throughout; the static site uses the current event's real name, host and dates and says "not published yet" for anything else | Static site build |

## Owner actions before submitting to Play

1. **Redeploy the `api` function**: `npm run functions:deploy` (after `npx supabase login` and
   `npx supabase link --project-ref ftbakkgugnhzjesvivgy`). Or add the repository secrets
   `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` so the "Deploy Edge Functions" workflow
   deploys; until now every run of it skipped because they are missing.
2. **Create the teams**: Super Admin → More → Teams → Import teams (CSV), with the template or
   the organisers' list (`docs/samples/teams-import-sample.csv` shows the format).
3. **Finish the Play reviewer volunteer**: once the teams exist, re-run `npm run provision:reviewers`
   (it stopped at the team membership because there were no teams), or import a row
   `Registration & Helpdesk,reviewer-volunteer@review.isf.local,,member` and give it a task.
4. **Host the privacy and deletion pages**: Google Play does not host them; Play Console asks
   for links to pages already on the web. Publish the `_site` folder built by
   `npm run build:static` (Vercel, GitHub Pages or the event website), then enter
   `<host>/privacy` under App content → Privacy policy and `<host>/delete-account` in the Data
   safety form, and set `EXPO_PUBLIC_PRIVACY_POLICY_URL` in `eas.json` (production) to the same
   privacy URL before building.
5. **Final schedule**: not received yet; it goes into the live sessions and
   `apps/mobile/src/features/admin/programme/sj26Programme.ts` once shared.

## AI Help Desk on the live project

The engine and the app's Ask screen work (tests, and a local run on content shaped like the live
database), but on the live project the Help Desk has never been set up:

- **No secrets.** "Set up AI Help Desk" (`.github/workflows/helpdesk-setup.yml`) has never run, so
  `HELPDESK_PACK_SECRET`, `HELPDESK_SERVICE_KEY` and `HELPDESK_OPS_SECRET` are missing. Every
  pack build since 17 Nov failed with `PACK_NOT_CONFIGURED` (15 rows in `helpdesk.failures`), so no
  pack exists and every question gets the "not available" reply with the fallback card. Add the
  repository secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` and `SUPABASE_JWT_SECRET`
  (dashboard → Project Settings → JWT Keys → Legacy JWT secret), then run the workflow.
- **No content.** There are no published FAQs or Help Desk answers, no help contacts, no
  urgent-safety route and no emergency guidance. The Help Desk answers only from that content
  (by design: predefined answers first, no invented facts), so it answers nothing until the
  organisers publish it under Content → AI Help Desk. Leave `HELPDESK_ENV` unset until the
  contacts, safety route, emergency guidance and wording templates exist; with it set to
  `production` the pack is refused without them.
- Then: Content → AI Help Desk → rebuild the pack, and ask a question in the app.
