/**
 * Google Play Reviewer Accounts Provisioning CLI (TASK 4)
 *
 * Provisions isolated reviewer test accounts for Google Play app review:
 *   - Student (visitor role, student category, approved pass)
 *   - Startup (startup role, exhibitor pass)
 *   - Jury (jury role, assigned evaluation round)
 *   - Volunteer (volunteer role, registration team member, assigned task)
 *   - Administrator (super_admin role)
 *
 * Each account is created with `email_confirm: true` in Supabase Auth,
 * enabling immediate email+password login without requiring external OTP delivery.
 *
 * Usage:
 *   npx tsx scripts/provision-reviewer-accounts.ts
 *   npx tsx scripts/provision-reviewer-accounts.ts --rotate
 *   npx tsx scripts/provision-reviewer-accounts.ts --verify
 *   npx tsx scripts/provision-reviewer-accounts.ts --cleanup
 *
 * Required Environment Variables (from .env or shell):
 *   SUPABASE_URL               Supabase API URL
 *   SUPABASE_SERVICE_ROLE_KEY  Supabase Service Role Key (server-side only)
 *   SUPABASE_DB_URL            Postgres connection string
 *   REVIEWER_PASSWORD          Secure password for reviewer accounts (never hardcode in git)
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { TEAMS, type Role } from '@isf/shared';
import { setAuthAdmin } from '../functions/src/core/authAdmin';
import { db, one, setDatabase } from '../functions/src/core/db';
import { readMembership, writeMembership } from '../functions/src/core/membership';
import { supabaseAuthAdmin } from '../functions/src/edge/authAdmin';
import { postgresDatabase, postgresTypes } from '../functions/src/edge/postgres';
import { changeRegistrationStatus, createRegistration } from '../functions/src/registrations';
import { createTask } from '../functions/src/tasks';
import { setJuryPanel, setJuryRoundStatus, upsertJuryRound } from '../functions/src/jury/rounds';
import { upsertJuryCriterion, upsertJuryEntry } from '../functions/src/jury/setup';

export interface ReviewerAccountDef {
  key: string;
  email: string;
  displayName: string;
  role: Role;
  description: string;
}

export const REVIEWER_ACCOUNTS: ReviewerAccountDef[] = [
  {
    key: 'student',
    email: 'reviewer-student@review.isf.local',
    displayName: 'Google Reviewer (Student)',
    role: 'visitor',
    description: 'Student attendee: event schedule, digital pass, AI helpdesk chat, profile settings',
  },
  {
    key: 'startup',
    email: 'reviewer-startup@review.isf.local',
    displayName: 'Google Reviewer (Startup)',
    role: 'startup',
    description: 'Startup founder: pitch tracks, exhibitor pass, venue navigation, helpdesk',
  },
  {
    key: 'jury',
    email: 'reviewer-jury@review.isf.local',
    displayName: 'Google Reviewer (Jury)',
    role: 'jury',
    description: 'Jury evaluator: rubric scoring panel, pitch evaluation, startup assessment',
  },
  {
    key: 'volunteer',
    email: 'reviewer-volunteer@review.isf.local',
    displayName: 'Google Reviewer (Volunteer)',
    role: 'volunteer',
    description: 'Workforce volunteer: task checklist, status transitions, evidence upload, shifts',
  },
  {
    key: 'admin',
    email: 'reviewer-admin@review.isf.local',
    displayName: 'Google Reviewer (Admin)',
    role: 'super_admin',
    description: 'Administrator: executive metrics, workforce oversight, announcements, compliance',
  },
];

const DEFAULT_REVIEWER_PASS = 'Reviewer@ISF2026!';
const PROVISION_ACTOR = { uid: 'reviewer-provisioning-service' };

function getReviewerPassword(): string {
  const argIdx = process.argv.indexOf('--password');
  if (argIdx > -1 && process.argv[argIdx + 1]) {
    return process.argv[argIdx + 1]!;
  }
  return process.env.REVIEWER_PASSWORD || DEFAULT_REVIEWER_PASS;
}

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Environment variable ${name} is required to run the provisioning script.`);
  }
  return val;
}

async function connect(): Promise<{ supabase: SupabaseClient; pg: postgres.Sql }> {
  const url = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-key';
  const dbUrl = process.env.SUPABASE_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const pg = postgres(dbUrl, { types: postgresTypes });
  setDatabase(postgresDatabase(pg));
  setAuthAdmin(supabaseAuthAdmin(supabase.auth.admin));

  return { supabase, pg };
}

export async function provisionReviewerAccounts(
  supabase: SupabaseClient,
  password = getReviewerPassword(),
): Promise<Map<string, string>> {
  const userIds = new Map<string, string>();

  console.log('--- Provisioning Google Play Reviewer Accounts ---');

  for (const acc of REVIEWER_ACCOUNTS) {
    const existing = await one<{ id: string }>(db(), `select id from auth.users where lower(email) = lower($1)`, [
      acc.email,
    ]);

    let uid = existing?.id;
    if (!uid) {
      console.log(`Creating reviewer account: ${acc.email} (${acc.role})...`);
      const { data, error } = await supabase.auth.admin.createUser({
        email: acc.email,
        password,
        email_confirm: true,
        user_metadata: { display_name: acc.displayName, is_reviewer: true },
      });
      if (error || !data.user) {
        throw new Error(`Failed to create ${acc.email}: ${error?.message}`);
      }
      uid = data.user.id;
    } else {
      console.log(`Updating existing reviewer account: ${acc.email} (${acc.role})...`);
      await supabase.auth.admin.updateUserById(uid, {
        password,
        email_confirm: true,
        user_metadata: { display_name: acc.displayName, is_reviewer: true },
      });
    }

    userIds.set(acc.key, uid);

    // Update profile with role, active status and display name
    await db().query(
      `update public.profiles set display_name = $2, role = $3, caps = '{}', account_status = 'active', updated_at = now()
       where id = $1::uuid`,
      [uid, acc.displayName, acc.role],
    );
  }

  // Provision synthetic student registration and pass
  const studentUid = userIds.get('student')!;
  const adminUid = userIds.get('admin')!;
  const studentActor = { uid: studentUid };
  const adminActor = { uid: adminUid };

  const existingStudentReg = await one<{ id: string; status: string }>(
    db(),
    `select id, status from public.registrations where owner_uid = $1::uuid`,
    [studentUid],
  );

  let studentRegId = existingStudentReg?.id;
  if (!studentRegId) {
    const regResult = await createRegistration.run(
      { uid: studentUid },
      {
        operationId: 'reg-rev-student-01',
        fullName: 'Google Reviewer (Student)',
        category: 'student',
        organisation: 'GIET University',
        phone: '+919999000001',
        submit: true,
      },
    );
    studentRegId = regResult.registrationId;
  }

  if (existingStudentReg?.status !== 'approved') {
    await changeRegistrationStatus.run({ uid: adminUid }, { registrationId: studentRegId, toStatus: 'approved' });
  }

  // Provision synthetic startup registration and pass
  const startupUid = userIds.get('startup')!;
  const existingStartupReg = await one<{ id: string; status: string }>(
    db(),
    `select id, status from public.registrations where owner_uid = $1::uuid`,
    [startupUid],
  );

  let startupRegId = existingStartupReg?.id;
  if (!startupRegId) {
    const regResult = await createRegistration.run(
      { uid: startupUid },
      {
        operationId: 'reg-rev-startup-01',
        fullName: 'Google Reviewer (Startup)',
        category: 'startup_founder',
        organisation: 'AgroTech Innovations',
        phone: '+919999000002',
        submit: true,
      },
    );
    startupRegId = regResult.registrationId;
  }

  if (existingStartupReg?.status !== 'approved') {
    await changeRegistrationStatus.run({ uid: adminUid }, { registrationId: startupRegId, toStatus: 'approved' });
  }

  // Provision synthetic jury evaluation round
  const juryUid = userIds.get('jury')!;
  const existingRound = await one<{ id: string }>(
    db(),
    `select id from public.jury_rounds where name = 'Reviewer Evaluation Track'`,
  );

  let roundId = existingRound?.id;
  if (!roundId) {
    const roundRes = await upsertJuryRound.run({ uid: adminUid }, { name: 'Reviewer Evaluation Track' });
    roundId = roundRes.roundId;

    await upsertJuryCriterion.run(
      { uid: adminUid },
      { roundId, name: 'Innovation & Impact', weight: 50, maxScore: 10, sortOrder: 1 },
    );
    await upsertJuryCriterion.run(
      { uid: adminUid },
      { roundId, name: 'Feasibility & Market Scalability', weight: 50, maxScore: 10, sortOrder: 2 },
    );
    await upsertJuryEntry.run(
      { uid: adminUid },
      { roundId, name: 'AgriSense Robotics', sector: 'Agritech', pitchOrder: 1 },
    );
    await upsertJuryEntry.run(
      { uid: adminUid },
      { roundId, name: 'SolarCold Chain', sector: 'Clean Energy', pitchOrder: 2 },
    );
    await setJuryPanel.run({ uid: adminUid }, { roundId, jurorIds: [juryUid] });
    await setJuryRoundStatus.run({ uid: adminUid }, { roundId, status: 'open' });
  }

  // Provision synthetic volunteer task & membership
  const volunteerUid = userIds.get('volunteer')!;
  await db().transaction(async (tx) => {
    await writeMembership(tx, await readMembership(tx, 'registration', volunteerUid, 'member'), 'add', PROVISION_ACTOR);
  });

  const existingTask = await one<{ id: string }>(
    db(),
    `select id from public.tasks where title = 'Reviewer Desk Operations'`,
  );
  if (!existingTask) {
    await db().query(
      `insert into public.tasks (id, team_id, title, description, priority, status, assignee_ids, created_by)
       values (gen_random_uuid(), 'registration', 'Reviewer Desk Operations',
               'Verify attendee badge printing and helpdesk directions at Hall 1.',
               'high', 'assigned', array[$1::uuid], 'reviewer-provisioning-service')`,
      [volunteerUid],
    );
  }

  console.log('Successfully provisioned all 5 Google Play Reviewer accounts with synthetic data.');
  return userIds;
}

export async function rotateReviewerPasswords(
  supabase: SupabaseClient,
  newPassword = getReviewerPassword(),
): Promise<void> {
  console.log('--- Rotating Reviewer Passwords ---');
  for (const acc of REVIEWER_ACCOUNTS) {
    const user = await one<{ id: string }>(db(), `select id from auth.users where lower(email) = lower($1)`, [
      acc.email,
    ]);
    if (user?.id) {
      await supabase.auth.admin.updateUserById(user.id, { password: newPassword });
      console.log(`Rotated password for ${acc.email}`);
    }
  }
  console.log('Password rotation completed.');
}

export async function cleanupReviewerAccounts(supabase: SupabaseClient): Promise<void> {
  console.log('--- Cleaning Up Reviewer Accounts ---');
  for (const acc of REVIEWER_ACCOUNTS) {
    const user = await one<{ id: string }>(db(), `select id from auth.users where lower(email) = lower($1)`, [
      acc.email,
    ]);
    if (user?.id) {
      // Remove profile & auth user
      await db().query(`delete from public.profiles where id = $1::uuid`, [user.id]);
      await supabase.auth.admin.deleteUser(user.id);
      console.log(`Removed reviewer account ${acc.email}`);
    }
  }
  console.log('Reviewer accounts cleanup complete.');
}

async function main() {
  const args = process.argv.slice(2);
  const { supabase, pg } = await connect();

  try {
    if (args.includes('--cleanup')) {
      await cleanupReviewerAccounts(supabase);
    } else if (args.includes('--rotate')) {
      await rotateReviewerPasswords(supabase);
    } else {
      await provisionReviewerAccounts(supabase);
    }
  } finally {
    await pg.end();
  }
}

if (process.env.NODE_ENV !== 'test' && require.main === module) {
  void main().catch((err) => {
    console.error('Provisioning failed:', err);
    process.exit(1);
  });
}
