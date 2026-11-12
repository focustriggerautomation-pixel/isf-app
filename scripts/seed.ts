/**
 * Seeds a Supabase project (local `npx supabase start` or your free dev
 * project) with verified event facts and test data.
 *
 *   npm run seed                       # uses the environment variables below
 *   npm run seed -- --bootstrap-admin you@example.org
 *       # one-time: make an existing account the first Super Admin (no data seeded)
 *
 * Required environment (put them in a git-ignored `.env` at the repo root, or
 * export them; never commit them):
 *   SUPABASE_URL               https://<ref>.supabase.co   (local: http://127.0.0.1:54321)
 *   SUPABASE_SERVICE_ROLE_KEY  service_role key — server-side only, never in the app
 *   SUPABASE_DB_URL            Postgres connection string (Session pooler URI on hosted projects;
 *                              local: postgresql://postgres:postgres@127.0.0.1:54322/postgres)
 * Optional:
 *   SUPABASE_PROD_PROJECT_REF  your production project ref; seeding it is refused
 *
 * Re-running is safe (rows are upserted, accounts reused, operations replayed
 * by their operation IDs). Only facts from the specification are seeded as
 * confirmed (dates, host institution); every session is TENTATIVE with times
 * TBA. No speakers, sponsors, rooms or travel claims.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { fromIst, ROLES, TEAMS, type Capability, type Role } from '@isf/shared';
import { assignVolunteer, createAssistanceRequest } from '../functions/src/assignments';
import { setAuthAdmin } from '../functions/src/core/authAdmin';
import type { Callable } from '../functions/src/core/callable';
import { readTeamCoordinator, writeTeamCoordinator } from '../functions/src/core/coordinators';
import { db, one, setDatabase } from '../functions/src/core/db';
import { readMembership, writeMembership } from '../functions/src/core/membership';
import { supabaseAuthAdmin } from '../functions/src/edge/authAdmin';
import { postgresDatabase, postgresTypes } from '../functions/src/edge/postgres';
import { changeRegistrationStatus, createRegistration, importRegistrationsCsv } from '../functions/src/registrations';
import { createTask, upsertShift } from '../functions/src/tasks';

/** Shared password for every seeded test account (development projects only). */
export const TEST_PASSWORD = 'Jathara@2026';
const SEED_ACTOR = { uid: 'seed' };

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx > -1 ? process.argv[idx + 1] : undefined;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see the comment at the top of scripts/seed.ts).`);
  return value;
}

/**
 * Grant Super Admin to an existing account. This is the only privileged grant
 * made outside setUserRole, needed once per project; it is audited.
 */
async function bootstrapAdmin(email: string): Promise<void> {
  await db().transaction(async (tx) => {
    const user = await one<{ id: string }>(tx, `select id from auth.users where lower(email) = lower($1)`, [email]);
    if (!user) throw new Error(`No account with e-mail ${email}. Sign up in the app first.`);
    await tx.query(
      `update public.profiles set role = 'super_admin', caps = '{}', account_status = 'active', updated_at = now()
       where id = $1::uuid`,
      [user.id],
    );
    await tx.query(
      `insert into public.audit_logs (actor_uid, actor_role, action, entity_type, entity_id, details)
       values ('bootstrap', 'system', 'user.role_change', 'user', $1, $2::jsonb)`,
      [user.id, JSON.stringify({ toRole: 'super_admin', reason: 'Bootstrap first Super Admin' })],
    );
  });
}

export async function seedContent(): Promise<void> {
  await db().transaction(async (tx) => {
    // The event row and its event_info row come from the events migration (R-07); only the summary is seeded.
    await tx.query(
      `update public.event_info set summary = $1, updated_at = now()
       where id = (select id from public.events where is_current)`,
      [
        'ISF Startup Jathara 2026 is organised by the International Startup Foundation and hosted at GIET University, ' +
          'Gunupur. The programme is being finalised; only verified details are published in this app.',
      ],
    );

    // The host institution is confirmed by the specification. Rooms are not.
    await tx.query(
      `insert into public.venues (id, name, address, is_confirmed, published)
       values ('giet-university', 'GIET University', 'Gunupur, Odisha', true, true)
       on conflict (id) do nothing`,
    );

    const faqs = [
      [
        'When is ISF Startup Jathara 2026?',
        'The main event runs 18–20 December 2026, with a welcome dinner on 17 December 2026.',
      ],
      [
        'Where is it held?',
        'At GIET University, Gunupur, Odisha. Exact venues for each session will be published here once confirmed.',
      ],
      [
        'Is the schedule final?',
        'No. The schedule is tentative; sessions, times and venues will be confirmed in this app.',
      ],
      [
        'Does registering mean I am approved?',
        'No. Event staff review every registration. Your status is shown on your Home tab.',
      ],
      [
        'How do I get help during the event?',
        'Use the Help tab. Your assigned volunteer, or the helpdesk if you have none yet, will respond.',
      ],
      ['What times does the app show?', 'All times are Indian Standard Time (IST, Asia/Kolkata).'],
    ];
    for (const [i, [question, answer]] of faqs.entries()) {
      await tx.query(
        `insert into public.faqs (id, question, answer, sort_order, published, status, version, published_at, published_by)
         values ($1, $2, $3, $4, true, 'published', 1, now(), 'seed')
         on conflict (id) do nothing`,
        [`faq-${i + 1}`, question, answer, i + 1],
      );
    }

    const sessions = [
      { id: 'welcome-dinner', title: 'Welcome Dinner', day: 17, hour: 19, track: null },
      { id: 'day-1', title: 'Startup Jathara — Day 1 programme', day: 18, hour: 10, track: 'Day 1' },
      { id: 'day-2', title: 'Startup Jathara — Day 2 programme', day: 19, hour: 10, track: 'Day 2' },
      { id: 'day-3', title: 'Startup Jathara — Day 3 programme', day: 20, hour: 10, track: 'Day 3' },
    ];
    for (const s of sessions) {
      const start = fromIst(2026, 12, s.day, s.hour, 0);
      await tx.query(
        `insert into public.sessions (id, title, description, start_at, end_at, time_confirmed, venue_id, venue_name,
           track, is_tentative, publication_status, version, published_by)
         values ($1, $2, 'Programme details will be published once verified.', $3::timestamptz, $4::timestamptz,
           false, 'giet-university', 'GIET University', $5, true, 'published', 1, 'seed')
         on conflict (id) do nothing`,
        [s.id, s.title, start.toISOString(), new Date(start.getTime() + 2 * 3_600_000).toISOString(), s.track],
      );
    }

    await tx.query(
      `insert into public.announcements (id, title, body, audience_roles, priority, publication_status, version,
         published_by, created_by)
       values ('welcome', 'Welcome to ISF Startup Jathara 2026',
         'This app will carry the verified schedule, venue details and updates. The schedule is tentative for now.',
         $1::text[], 'normal', 'published', 1, 'seed', 'seed')
       on conflict (id) do nothing`,
      [[...ROLES]],
    );
  });
}

const TEAM_DESCRIPTIONS: Record<string, string> = {
  management: 'Overall coordination, cross-team decisions and escalations.',
  registration: 'Registration desk, QR check-in and visitor helpdesk.',
  hospitality: 'Guest hospitality and accommodation support.',
  transport: 'Arrivals, pickups and on-site logistics.',
  food: 'Meals, refreshments and facilities.',
  programme: 'Session operations, stages and schedules.',
  media: 'Photography, social media and design.',
  safety: 'Volunteer welfare, safety and first response.',
};

export async function seedTeams(): Promise<void> {
  for (const team of TEAMS) {
    // Never reset membership arrays on a re-run; they mirror team_memberships.
    await db().query(
      `insert into public.teams (id, name, description, leads_can_approve_tasks) values ($1, $2, $3, $4)
       on conflict (id) do nothing`,
      [team.id, team.name, TEAM_DESCRIPTIONS[team.id] ?? '', team.id === 'food'],
    );
  }
}

interface SeedPerson {
  key: string;
  email: string;
  displayName: string;
  role: Role;
  caps?: Capability[];
  phone?: string;
  memberOf?: string[];
  leads?: string[];
  coordinates?: string[];
}

/** One test login per role, plus sample staff. Phone numbers are fictitious. */
export const PEOPLE: SeedPerson[] = [
  { key: 'admin', email: 'super-admin@demo.isf.local', displayName: 'Test Super Admin', role: 'super_admin' },
  {
    key: 'faculty',
    email: 'faculty@demo.isf.local',
    displayName: 'Test Faculty Coordinator',
    role: 'faculty',
    phone: '+910000000101',
    coordinates: ['food', 'registration'],
  },
  {
    key: 'desk',
    email: 'desk@demo.isf.local',
    displayName: 'Test Desk Staff',
    role: 'desk',
    caps: ['assignVisitors'],
    phone: '+910000000102',
    memberOf: ['registration'],
  },
  {
    key: 'lead',
    email: 'lead@demo.isf.local',
    displayName: 'Test Team Lead',
    role: 'lead',
    caps: ['approveTasks'],
    phone: '+910000000103',
    memberOf: ['food'],
    leads: ['food'],
  },
  {
    key: 'volunteer',
    email: 'volunteer@demo.isf.local',
    displayName: 'Test Volunteer',
    role: 'volunteer',
    phone: '+910000000104',
    memberOf: ['food'],
  },
  { key: 'visitor', email: 'visitor@demo.isf.local', displayName: 'Test Visitor', role: 'visitor' },
  { key: 'jury', email: 'jury@demo.isf.local', displayName: 'Test Jury Member', role: 'jury' },
  { key: 'speaker', email: 'speaker@demo.isf.local', displayName: 'Test Speaker', role: 'speaker' },
  { key: 'startup', email: 'startup@demo.isf.local', displayName: 'Test Startup Founder', role: 'startup' },
  {
    key: 'faculty2',
    email: 'faculty2@demo.isf.local',
    displayName: 'Sample Faculty Two',
    role: 'faculty',
    coordinates: ['programme', 'media'],
  },
  {
    key: 'lead2',
    email: 'lead2@demo.isf.local',
    displayName: 'Sample Lead Two',
    role: 'lead',
    memberOf: ['programme'],
    leads: ['programme'],
  },
  {
    key: 'volunteer2',
    email: 'volunteer2@demo.isf.local',
    displayName: 'Sample Volunteer Two',
    role: 'volunteer',
    memberOf: ['registration'],
  },
  {
    key: 'volunteer3',
    email: 'volunteer3@demo.isf.local',
    displayName: 'Sample Volunteer Three',
    role: 'volunteer',
    memberOf: ['programme'],
  },
  {
    key: 'volunteer4',
    email: 'volunteer4@demo.isf.local',
    displayName: 'Sample Volunteer Four',
    role: 'volunteer',
    memberOf: ['hospitality'],
  },
];

/** Seeded account IDs by person key (Supabase assigns the UUIDs). */
const ids = new Map<string, string>();
const uidOf = (key: string): string => {
  const id = ids.get(key);
  if (!id) throw new Error(`Unknown seed person ${key}`);
  return id;
};

export async function seedPeople(admin: SupabaseClient): Promise<void> {
  for (const p of PEOPLE) {
    const existing = await one<{ id: string }>(db(), `select id from auth.users where lower(email) = lower($1)`, [
      p.email,
    ]);
    let id = existing?.id;
    if (!id) {
      // Confirmed accounts with a password; the sign-up trigger creates the visitor profile.
      const { data, error } = await admin.auth.admin.createUser({
        email: p.email,
        password: TEST_PASSWORD,
        email_confirm: true,
        user_metadata: { display_name: p.displayName },
      });
      if (error || !data.user) throw new Error(`Could not create ${p.email}: ${error?.message ?? 'no user'}`);
      id = data.user.id;
    }
    ids.set(p.key, id);
    // Role and contact details as setUserRole/inviteUser would set them. Team
    // scope is left to the membership helpers below (kept on re-runs).
    await db().query(
      `update public.profiles set display_name = $2, role = $3, caps = $4::text[], phone = $5,
         account_status = 'active', pref_share_contact = $6, updated_at = now()
       where id = $1::uuid`,
      [id, p.displayName, p.role, p.caps ?? [], p.phone ?? null, p.role === 'volunteer'],
    );
  }
  // Memberships and supervision go through the same helpers as the Edge Function.
  for (const p of PEOPLE) {
    const id = uidOf(p.key);
    for (const teamId of p.memberOf ?? []) {
      await db().transaction(async (tx) =>
        writeMembership(tx, await readMembership(tx, teamId, id, 'member'), 'add', SEED_ACTOR),
      );
    }
    for (const teamId of p.leads ?? []) {
      await db().transaction(async (tx) =>
        writeMembership(tx, await readMembership(tx, teamId, id, 'lead'), 'add', SEED_ACTOR),
      );
    }
    for (const teamId of p.coordinates ?? []) {
      await db().transaction(async (tx) =>
        writeTeamCoordinator(tx, await readTeamCoordinator(tx, teamId, id), id, SEED_ACTOR, 'Seed data'),
      );
    }
  }
}

/**
 * Run an operation exactly as the `api` Edge Function would, as a seeded
 * user — so sample data goes through the same validation, transactions and audit.
 */
const runAs = <R>(fn: Callable<R>, key: string, data: unknown): Promise<R> => fn.run({ uid: uidOf(key) }, data);

const SAMPLE_VISITORS_CSV = [
  'sourceRecordId,fullName,email,phone,organisation,category,status,updated_at,pickupRequired',
  'seed-web-001,Sample Visitor One,sample.visitor1@example.org,+910000000201,Sample College,Student,Registered,2026-11-01T09:00:00Z,no',
  'seed-web-002,Sample Visitor Two,sample.visitor2@example.org,+910000000202,Sample Startup,Startup founder,Approved,2026-11-01T09:00:00Z,yes',
  'seed-web-003,Sample Visitor Three,sample.visitor3@example.org,,Sample Fund,Investor,Approved,2026-11-01T09:00:00Z,no',
  'seed-web-004,Sample Visitor Four,sample.visitor4@example.org,,Sample University,Delegate,Under review,2026-11-01T09:00:00Z,no',
  'seed-web-005,Sample Visitor Five,sample.visitor5@example.org,,Sample Media,Media,Waitlisted,2026-11-01T09:00:00Z,no',
].join('\n');

export async function seedVisitors(): Promise<void> {
  await runAs(importRegistrationsCsv, 'admin', {
    operationId: 'seed-import-visitors-v1',
    sourceSystem: 'website',
    csv: SAMPLE_VISITORS_CSV,
  });
  const reg = await runAs(createRegistration, 'visitor', {
    operationId: 'seed-test-visitor-registration',
    fullName: 'Test Visitor',
    organisation: 'Test Organisation',
    category: 'delegate',
    phone: '+910000000105',
    submit: true,
  });
  const current = await one<{ status: string; active_assignment_id: string | null }>(
    db(),
    `select status, active_assignment_id from public.registrations where id = $1::uuid`,
    [reg.registrationId],
  );
  if (current?.status !== 'approved') {
    await runAs(changeRegistrationStatus, 'admin', { registrationId: reg.registrationId, toStatus: 'approved' });
  }
  if (!current?.active_assignment_id) {
    await runAs(assignVolunteer, 'admin', {
      registrationId: reg.registrationId,
      volunteerUserId: uidOf('volunteer'),
      reason: 'Seed data',
    });
    await runAs(createAssistanceRequest, 'visitor', {
      operationId: 'seed-visitor-help-1',
      description: 'Where can I collect my event kit?',
      category: 'directions',
    });
  }
}

/** Sample operational work. Locations are generic placeholders, never invented venues. */
export async function seedWork(): Promise<void> {
  const at = (day: number, hour: number, minute = 0) => fromIst(2026, 12, day, hour, minute).toISOString();
  const tasks: { as: string; input: Record<string, unknown> }[] = [
    {
      as: 'lead',
      input: {
        operationId: 'seed-task-food-1',
        teamId: 'food',
        title: 'Set up refreshment counters',
        description: 'Counters stocked with water and snacks before registration opens.',
        locationText: 'Location to be confirmed',
        priority: 'high',
        startAt: at(18, 6, 30),
        dueAt: at(18, 8, 30),
        assigneeIds: [uidOf('volunteer')],
        publish: true,
      },
    },
    {
      as: 'lead',
      input: {
        operationId: 'seed-task-food-2',
        teamId: 'food',
        title: 'Plan drinking water refill rounds',
        priority: 'medium',
        requiresAcknowledgement: true,
        assigneeIds: [uidOf('volunteer')],
        publish: true,
      },
    },
    {
      as: 'lead',
      input: {
        operationId: 'seed-task-food-3',
        teamId: 'food',
        title: 'Draft: lunch queue layout',
        priority: 'low',
        publish: false,
      },
    },
    {
      as: 'admin',
      input: {
        operationId: 'seed-task-reg-1',
        teamId: 'registration',
        title: 'Prepare the check-in desk',
        description: 'Test QR scanning on two phones and keep a printed reference list as backup.',
        priority: 'urgent',
        dueAt: at(17, 16, 0),
        assigneeIds: [uidOf('volunteer2'), uidOf('desk')],
        publish: true,
      },
    },
    {
      as: 'lead2',
      input: {
        operationId: 'seed-task-prog-1',
        teamId: 'programme',
        title: 'Stage readiness check',
        priority: 'high',
        requiresReview: true,
        assigneeIds: [uidOf('volunteer3')],
        publish: true,
      },
    },
  ];
  for (const t of tasks) await runAs(createTask, t.as, t.input);

  const shifts = [
    {
      as: 'lead',
      teamId: 'food',
      title: 'Breakfast service',
      start: at(18, 7),
      end: at(18, 10),
      assigneeIds: [uidOf('volunteer')],
    },
    {
      as: 'admin',
      teamId: 'registration',
      title: 'Registration desk — morning',
      start: at(18, 8),
      end: at(18, 12),
      assigneeIds: [uidOf('desk'), uidOf('volunteer2')],
    },
  ];
  for (const s of shifts) {
    const existing = await one(db(), `select 1 from public.shifts where team_id = $1 and title = $2`, [
      s.teamId,
      s.title,
    ]);
    if (existing) continue;
    await runAs(upsertShift, s.as, {
      teamId: s.teamId,
      title: s.title,
      startAt: s.start,
      endAt: s.end,
      assigneeIds: s.assigneeIds,
      locationText: 'Location to be confirmed',
    });
  }
}

async function main() {
  const url = requireEnv('SUPABASE_URL');
  const prodRef = process.env.SUPABASE_PROD_PROJECT_REF;
  const adminEmail = argValue('--bootstrap-admin');
  if (prodRef && url.includes(prodRef) && !adminEmail) {
    throw new Error('Refusing to seed the production project (SUPABASE_PROD_PROJECT_REF).');
  }
  const sql = postgres(requireEnv('SUPABASE_DB_URL'), {
    prepare: false,
    max: 1,
    onnotice: () => {},
    types: postgresTypes,
  });
  setDatabase(postgresDatabase(sql));
  const admin = createClient(url, requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  setAuthAdmin(supabaseAuthAdmin(admin.auth.admin));
  try {
    if (adminEmail) {
      await bootstrapAdmin(adminEmail);
      console.log(`✔ ${adminEmail} is now Super Admin. The app picks up the new role immediately.`);
      return;
    }
    console.log(`Seeding ${url}…`);
    await seedContent();
    console.log('✔ event info, venue, FAQs, tentative sessions and announcement');
    await seedTeams();
    console.log(`✔ ${TEAMS.length} operational teams`);
    await seedPeople(admin);
    console.log(`✔ ${PEOPLE.length} people (one test login per role, password ${TEST_PASSWORD})`);
    await seedVisitors();
    console.log('✔ sample registrations (5 website + test visitor approved, assigned, with a help request)');
    await seedWork();
    console.log('✔ sample tasks (published, draft, needs acknowledgement) and shifts');
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
