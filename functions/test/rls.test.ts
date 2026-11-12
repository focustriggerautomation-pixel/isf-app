/**
 * Row-level security, column privileges and storage policies, exercised as
 * real `anon` / `authenticated` clients (the role and JWT claims PostgREST
 * would set). Replaces the Firestore/Storage rules tests.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { assignVolunteer, createAssistanceRequest } from '../src/assignments';
import { db, type Sql } from '../src/core/db';
import { enqueueNotification } from '../src/core/notify';
import { createRegistration } from '../src/registrations';
import { setUserRole } from '../src/roles';
import { createTask } from '../src/tasks';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { approve, call, createUser, opId, seedTeams, uid, type TestUser } from './helpers';

const U = {
  visitor: { uid: uid('visitor-1'), role: 'visitor' },
  visitor2: { uid: uid('visitor-2'), role: 'visitor' },
  volunteer: { uid: uid('volunteer-1'), role: 'volunteer', scope: { memberTeamIds: ['food'] } },
  teammate: { uid: uid('volunteer-3'), role: 'volunteer', scope: { memberTeamIds: ['food'] } },
  volunteer2: { uid: uid('volunteer-2'), role: 'volunteer', scope: { memberTeamIds: ['media'] } },
  faculty: { uid: uid('faculty-1'), role: 'faculty', scope: { facultyTeamIds: ['food'] } },
  faculty2: { uid: uid('faculty-2'), role: 'faculty', scope: { facultyTeamIds: ['media'] } },
  desk: { uid: uid('desk-1'), role: 'desk', caps: ['assignVisitors'] },
  lead: { uid: uid('lead-1'), role: 'lead', scope: { leadTeamIds: ['food'] } },
  lead2: { uid: uid('lead-2'), role: 'lead', scope: { leadTeamIds: ['media'] } },
  admin: { uid: uid('admin-1'), role: 'super_admin' },
  suspendedAdmin: { uid: uid('admin-2'), role: 'super_admin', status: 'suspended' },
} satisfies Record<string, TestUser>;

/** Run `work` as a client: signed in as `user`, or anonymous when null. RLS applies. */
const as = <T>(user: TestUser | null, work: (sql: Sql) => Promise<T>) => asClient(testPg(), user?.uid ?? null, work);

/** Rows of `table` the user can see (optionally narrowed by a condition). */
const visible = (user: TestUser | null, table: string, where = 'true', params: unknown[] = []) =>
  as(user, (sql) => sql.query(`select * from public.${table} where ${where}`, params)).then((r) => r.length);

/** Rows a write statement changed (append `returning 1`); RLS-filtered updates change 0 rows. */
const changed = (user: TestUser | null, text: string, params: unknown[] = []) =>
  as(user, (sql) => sql.query(`${text} returning 1`, params)).then((r) => r.length);

const DENIED = /permission denied|row-level security|violates check constraint/;
const denied = (user: TestUser | null, text: string, params: unknown[] = []) =>
  expect(as(user, (sql) => sql.query(text, params))).rejects.toThrow(DENIED);

let registrationId: string;
let taskId: string;

beforeEach(async () => {
  await seedTeams();
  for (const u of Object.values(U)) await createUser(u);
  await db().query(
    `update public.teams set member_user_ids = array[$1::uuid, $2::uuid], lead_user_ids = array[$3::uuid],
       faculty_coordinator_ids = array[$4::uuid] where id = 'food'`,
    [U.volunteer.uid, U.teammate.uid, U.lead.uid, U.faculty.uid],
  );
  await db().query(
    `insert into public.team_memberships (team_id, user_id, membership_role, started_by)
     values ('food', $1::uuid, 'member', 'seed'), ('media', $2::uuid, 'member', 'seed')`,
    [U.volunteer.uid, U.volunteer2.uid],
  );

  ({ registrationId } = await call(createRegistration, U.visitor, {
    operationId: opId('r'),
    fullName: 'Asha Rao',
    category: 'student',
    phone: '+919876543210',
  }));
  await approve(U.admin, registrationId);
  await call(assignVolunteer, U.desk, { registrationId, volunteerUserId: U.volunteer.uid });
  ({ taskId } = await call(createTask, U.lead, {
    operationId: opId('t'),
    teamId: 'food',
    title: 'Set up food stalls',
    priority: 'medium',
    assigneeIds: [U.volunteer.uid],
    publish: true,
  }));
  await db().transaction((tx) =>
    enqueueNotification(tx, {
      recipientUids: [U.volunteer.uid],
      type: 'task_assigned',
      entityType: 'task',
      entityId: taskId,
    }),
  );
});

describe('identity', () => {
  it('owners and active Super Admins read a profile; nobody else does', async () => {
    expect(await visible(U.visitor, 'profiles')).toBe(1);
    expect(await visible(U.admin, 'profiles')).toBe(Object.keys(U).length);
    expect(await visible(U.lead, 'profiles', 'id = $1', [U.volunteer.uid])).toBe(0);
    expect(await visible(U.suspendedAdmin, 'profiles')).toBe(1); // only their own
    expect(await visible(null, 'profiles')).toBe(0);
  });

  it('no client can change a role, capability, scope or status — not even Super Admin (§13.5)', async () => {
    await denied(U.visitor, `update public.profiles set role = 'super_admin' where id = auth.uid()`);
    await denied(U.visitor, `update public.profiles set lead_team_ids = '{food}' where id = auth.uid()`);
    await denied(U.admin, `update public.profiles set role = 'lead' where id = $1`, [U.visitor.uid]);
    await denied(U.visitor, `insert into public.profiles (id, role) values (gen_random_uuid(), 'lead')`);
  });

  it('staff see listed staff; visitors see only themselves', async () => {
    expect(await visible(U.volunteer2, 'staff_directory', 'user_id = $1', [U.lead.uid])).toBe(1);
    expect(await visible(U.visitor, 'staff_directory', 'user_id = $1', [U.lead.uid])).toBe(0);
    expect(await visible(U.volunteer, 'staff_directory', 'user_id = $1', [U.visitor2.uid])).toBe(0); // delisted
  });

  it('owners manage their own device tokens only', async () => {
    expect(
      await changed(
        U.volunteer,
        `insert into public.devices (user_id, device_id, token, platform) values (auth.uid(), 'd1', 't', 'android')`,
      ),
    ).toBe(1);
    await denied(
      U.volunteer2,
      `insert into public.devices (user_id, device_id, token, platform) values ($1, 'd2', 't', 'ios')`,
      [U.volunteer.uid],
    );
    expect(await visible(U.volunteer2, 'devices')).toBe(0);
    expect(await changed(U.volunteer, `delete from public.devices where device_id = 'd1'`)).toBe(1);
  });

  it('owners read their inbox and can only mark items read', async () => {
    const mine = await db().query(`select 1 from public.inbox where user_id = $1::uuid`, [U.volunteer.uid]);
    expect(mine.length).toBeGreaterThan(0);
    expect(await visible(U.volunteer, 'inbox')).toBe(mine.length);
    expect(await visible(U.volunteer2, 'inbox')).toBe(0);
    expect(await changed(U.volunteer, `update public.inbox set read_at = now()`)).toBe(mine.length);
    expect(await changed(U.volunteer2, `update public.inbox set read_at = now()`)).toBe(0);
    await denied(U.volunteer, `update public.inbox set title = 'changed'`);
    await denied(U.volunteer, `delete from public.inbox`);
    await denied(
      U.volunteer,
      `insert into public.inbox (user_id, type, title, body) values (auth.uid(), 'x', 'fake', 'fake')`,
    );
  });

  it('teams are visible to their members and supervisors only, and never writable', async () => {
    for (const u of [U.volunteer, U.lead, U.faculty, U.admin]) {
      expect(await visible(u, 'teams', `id = 'food'`)).toBe(1);
    }
    for (const u of [U.volunteer2, U.lead2, U.visitor, U.desk]) {
      expect(await visible(u, 'teams', `id = 'food'`)).toBe(0);
    }
    await denied(U.lead, `update public.teams set member_user_ids = '{}' where id = 'food'`);
  });

  it('membership history: own records and supervised teams only', async () => {
    expect(await visible(U.volunteer, 'team_memberships')).toBe(1);
    expect(await visible(U.lead, 'team_memberships', `team_id = 'food'`)).toBe(1);
    expect(await visible(U.lead, 'team_memberships', `team_id = 'media'`)).toBe(0);
  });
});

describe('registrations, passes and check-in (§8, §13.3)', () => {
  it('owner, desk, admin, the assigned volunteer and team supervisors see the registration', async () => {
    for (const u of [U.visitor, U.desk, U.admin, U.volunteer, U.lead, U.faculty]) {
      expect(await visible(u, 'registrations')).toBe(1);
    }
    for (const u of [U.visitor2, U.volunteer2, U.teammate, U.lead2, U.faculty2, null]) {
      expect(await visible(u, 'registrations')).toBe(0);
    }
  });

  it('contact details are for the owner, desk and Super Admin only', async () => {
    for (const u of [U.visitor, U.desk, U.admin]) expect(await visible(u, 'registration_contacts')).toBe(1);
    for (const u of [U.volunteer, U.lead, U.visitor2]) expect(await visible(u, 'registration_contacts')).toBe(0);
  });

  it('the QR pass token is readable by its owner only — not even by staff', async () => {
    expect(await visible(U.visitor, 'registration_passes')).toBe(1);
    for (const u of [U.admin, U.desk, U.volunteer, U.visitor2]) expect(await visible(u, 'registration_passes')).toBe(0);
  });

  it('nobody approves or checks in by writing directly (§8.1, §8.2)', async () => {
    await denied(U.visitor, `update public.registrations set status = 'approved'`);
    await denied(U.admin, `update public.registrations set check_in_status = 'checked_in'`);
    await denied(
      U.desk,
      `insert into public.checkins (registration_id, status, method, checked_in_at, checked_in_by)
      values ($1, 'checked_in', 'qr', now(), 'x')`,
      [registrationId],
    );
  });
});

describe('assignments and assistance (§6.3, §17.3)', () => {
  it('the visitor, their volunteer and the desk see the assignment; others do not', async () => {
    for (const u of [U.visitor, U.volunteer, U.desk, U.lead]) expect(await visible(u, 'assignments')).toBe(1);
    for (const u of [U.visitor2, U.volunteer2, U.teammate]) expect(await visible(u, 'assignments')).toBe(0);
  });

  it('a volunteer who loses their role loses access to their past visitors at once', async () => {
    await call(setUserRole, U.admin, { uid: U.volunteer.uid, role: 'visitor', caps: [], reason: 'Left volunteering' });
    expect(await visible(U.volunteer, 'assignments')).toBe(0);
    expect(await visible(U.volunteer, 'registrations')).toBe(0);
    expect(await visible(U.volunteer, 'tasks')).toBe(0);
  });

  it('help requests are visible to the requester and the people handling them', async () => {
    const { requestId } = await call(createAssistanceRequest, U.visitor2, {
      operationId: opId('h'),
      description: 'Lost my badge near the gate',
    });
    expect(await visible(U.visitor2, 'assistance_requests', 'id = $1', [requestId])).toBe(1);
    expect(await visible(U.desk, 'assistance_requests', 'id = $1', [requestId])).toBe(1); // helpdesk team
    expect(await visible(U.visitor, 'assistance_requests', 'id = $1', [requestId])).toBe(0);
    expect(await visible(U.volunteer2, 'assistance_requests', 'id = $1', [requestId])).toBe(0);
    expect(await visible(U.visitor2, 'assistance_updates')).toBe(1);
  });
});

describe('tasks and evidence (§9)', () => {
  it('assignees, team supervisors and Super Admin see a task; unassigned teammates do not', async () => {
    for (const u of [U.volunteer, U.lead, U.faculty, U.admin]) expect(await visible(u, 'tasks')).toBe(1);
    for (const u of [U.teammate, U.volunteer2, U.lead2, U.visitor]) expect(await visible(u, 'tasks')).toBe(0);
    expect(await visible(U.volunteer, 'task_history')).toBe(1);
    expect(await visible(U.teammate, 'task_history')).toBe(0);
    await denied(U.volunteer, `update public.tasks set status = 'completed'`);
  });

  it('assignees upload evidence only into their own folder of their task', async () => {
    const upload = (u: TestUser, path: string) =>
      as(u, (sql) =>
        sql.query(`insert into storage.objects (bucket_id, name) values ('evidence', $1) returning 1`, [path]),
      );
    await expect(upload(U.volunteer, `taskEvidence/${taskId}/${U.volunteer.uid}/1.jpg`)).resolves.toHaveLength(1);
    await expect(upload(U.volunteer, `taskEvidence/${taskId}/${U.teammate.uid}/2.jpg`)).rejects.toThrow(DENIED);
    await expect(upload(U.teammate, `taskEvidence/${taskId}/${U.teammate.uid}/3.jpg`)).rejects.toThrow(DENIED);
    await expect(upload(U.volunteer, `elsewhere/${taskId}/${U.volunteer.uid}/4.jpg`)).rejects.toThrow(DENIED);

    await db().query(`insert into storage.objects (bucket_id, name) values ('evidence', $1)`, [
      `taskEvidence/${taskId}/${U.volunteer.uid}/seeded.jpg`,
    ]);
    const objects = (u: TestUser) =>
      as(u, (sql) => sql.query(`select name from storage.objects where bucket_id = 'evidence'`)).then((r) => r.length);
    expect(await objects(U.lead)).toBe(2); // the upload above and the seeded one
    expect(await objects(U.faculty)).toBe(2);
    expect(await objects(U.teammate)).toBe(0);
  });

  it('evidence takes photo formats only: no SVG or other scriptable files', async () => {
    const [bucket] = await db().query<{ allowed_mime_types: string[] }>(
      `select allowed_mime_types from storage.buckets where id = 'evidence'`,
    );
    expect(bucket?.allowed_mime_types).toEqual(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
    const upload = (name: string) =>
      as(U.volunteer, (sql) =>
        sql.query(`insert into storage.objects (bucket_id, name) values ('evidence', $1) returning 1`, [
          `taskEvidence/${taskId}/${U.volunteer.uid}/${name}`,
        ]),
      );
    await expect(upload('photo.JPG')).resolves.toHaveLength(1);
    await expect(upload('photo.heic')).resolves.toHaveLength(1);
    for (const name of ['drawing.svg', 'page.html', 'photo.jpg.svg', 'noextension']) {
      await expect(upload(name)).rejects.toThrow(DENIED);
    }
  });
});

describe('event content (§15)', () => {
  beforeEach(async () => {
    await testPg().exec(
      `insert into public.venues (id, name, published) values ('hall-a', 'Hall A', true), ('hall-x', 'Hall X', false);
       insert into public.sessions (id, title, start_at, end_at, publication_status, published_by) values
         ('open', 'Opening', now(), now() + interval '1 hour', 'published', 'seed'),
         ('gone', 'Withdrawn', now(), now() + interval '1 hour', 'withdrawn', 'seed');
       insert into public.announcements (id, title, body, audience_roles, publication_status, published_by, created_by) values
         ('all', 'Welcome', 'Hello', '{visitor}', 'published', 'seed', 'seed'),
         ('staff', 'Briefing', 'Staff only', '{volunteer,lead}', 'published', 'seed', 'seed'),
         ('old', 'Old', 'Withdrawn', '{visitor}', 'withdrawn', 'seed', 'seed');`,
    );
  });

  it('published content is public, even signed out; withdrawn content is Super Admin only', async () => {
    expect(await visible(null, 'sessions')).toBe(1);
    expect(await visible(null, 'venues')).toBe(1);
    expect(await visible(U.admin, 'sessions')).toBe(2);
    expect(await visible(U.admin, 'venues')).toBe(2);
    expect(await visible(null, 'announcements')).toBe(1);
    expect(await visible(U.volunteer, 'announcements')).toBe(2);
    expect(await visible(U.visitor, 'announcements')).toBe(1);
    expect(await visible(U.admin, 'announcements')).toBe(3);
  });

  it('reference content is written only through the api, even by Super Admin (Help Desk pack, HDP-06)', async () => {
    await denied(U.admin, `insert into public.venues (id, name) values ('hall-b', 'Hall B')`);
    await denied(U.lead, `insert into public.venues (id, name) values ('hall-c', 'Hall C')`);
    await denied(null, `insert into public.venues (id, name) values ('hall-d', 'Hall D')`);
    await denied(U.admin, `update public.venues set name = 'Changed' where id = 'hall-a'`);
    await denied(U.admin, `delete from public.venues where id = 'hall-a'`);
  });

  it('drafts are Super Admin only, attributed to their author, and can never publish', async () => {
    let n = 0;
    const draft = (by: string, status = 'draft') =>
      `insert into public.session_drafts (id, title, start_at, end_at, updated_by, status)
       values ('d-${++n}', 'Keynote', now(), now() + interval '1 hour', '${by}', '${status}')`;
    expect(await changed(U.admin, draft(U.admin.uid))).toBe(1);
    // A forged author is replaced by the real one (authorship is server-set).
    expect(await changed(U.admin, draft(U.lead.uid))).toBe(1);
    const authors = await db().query<{ updated_by: string }>(`select distinct updated_by from public.session_drafts`);
    expect(authors).toEqual([{ updated_by: U.admin.uid }]);
    await denied(U.admin, draft(U.admin.uid, 'published'));
    await denied(U.lead, draft(U.lead.uid));
    expect(await visible(U.lead, 'session_drafts')).toBe(0);
    await denied(
      U.admin,
      `insert into public.sessions (id, title, start_at, end_at, published_by)
      values ('direct', 'Direct', now(), now() + interval '1 hour', 'x')`,
    );
  });
});

describe('trusted records (§13.4)', () => {
  it('audit history is read-only for Super Admin and invisible to others', async () => {
    expect(await visible(U.admin, 'audit_logs')).toBeGreaterThan(0);
    expect(await visible(U.lead, 'audit_logs')).toBe(0);
    expect(await visible(U.suspendedAdmin, 'audit_logs')).toBe(0);
    await denied(U.admin, `update public.audit_logs set action = 'tampered'`);
    await denied(U.admin, `delete from public.audit_logs`);
    await denied(
      U.admin,
      `insert into public.audit_logs (actor_uid, actor_role, action, entity_type, entity_id)
      values ('x', 'x', 'forged', 'x', 'x')`,
    );
  });

  it('server-only tables are closed to every client', async () => {
    for (const table of ['notification_outbox', 'idempotency_keys']) {
      await denied(U.admin, `select * from public.${table}`);
      await denied(null, `select * from public.${table}`);
    }
    expect(await visible(U.lead, 'export_jobs')).toBe(0);
    expect(await visible(U.lead, 'integration_jobs')).toBe(0);
  });

  it('the scheduled scans cannot be run by clients', async () => {
    await denied(U.admin, `select app.scan_overdue_tasks()`);
    await denied(null, `select app.remind_upcoming_shifts()`);
  });
});
