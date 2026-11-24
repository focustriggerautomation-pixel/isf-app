import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TEAMS } from '@isf/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, one } from '../src/core/db';
import { createTask, importTeamsCsv } from '../src/tasks';
import { auditEntries, call, createUser, expectError, opId, row, uid, type TestUser } from './helpers';

// The live project has no team rows (the development seed is the only other place that made
// them). Super Admin creates them, and fills them, by importing the organisers' team list.
const admin: TestUser = { uid: uid('admin-import'), role: 'super_admin' };
const otherAdmin: TestUser = { uid: uid('admin-other'), role: 'super_admin' };
const visitor: TestUser = { uid: uid('visitor-import'), role: 'visitor' };
const desk: TestUser = { uid: uid('desk-import'), role: 'desk' };
const faculty: TestUser = { uid: uid('faculty-import'), role: 'faculty' };
const faculty2: TestUser = { uid: uid('faculty-import-2'), role: 'faculty' };
const juror: TestUser = { uid: uid('jury-import'), role: 'jury' };
const lead: TestUser = { uid: uid('lead-import'), role: 'lead' };

const email = (label: string) => `${label}@test.local`;
const csv = (...lines: string[]) => ['team,email,name,position', ...lines].join('\n');
const importAs = (user: TestUser, text: string) => call(importTeamsCsv, user, { csv: text });
const profile = (id: string) =>
  one<{ role: string; member_team_ids: string[]; lead_team_ids: string[]; faculty_team_ids: string[] }>(
    db(),
    `select role, member_team_ids, lead_team_ids, faculty_team_ids from public.profiles where id = $1::uuid`,
    [id],
  );

beforeEach(async () => {
  for (const u of [admin, otherAdmin, visitor, desk, faculty, faculty2, juror, lead]) await createUser(u);
});

describe('importTeamsCsv: teams', () => {
  it('creates the teams named in the file, so a Super Admin can then create a task', async () => {
    const res = await importAs(admin, csv('Volunteer & Safety,,,', 'media,,,'));
    expect(res.teamsCreated).toBe(2);
    expect(res.rows.map((r) => r.outcome)).toEqual(['added', 'added']);
    const safety = TEAMS.find((t) => t.id === 'safety')!;
    expect(await row('teams', { id: 'safety' })).toMatchObject({ name: safety.name, status: 'active' });
    expect(await row('teams', { id: 'media' })).toBeTruthy();
    expect(await row('teams', { id: 'food' })).toBeUndefined();

    const task = await call(createTask, admin, {
      operationId: opId('t'),
      teamId: 'safety',
      title: 'Ghee khatam',
      priority: 'medium',
    });
    expect(await row('tasks', { id: task.taskId })).toMatchObject({ teamId: 'safety' });
    expect((await auditEntries('team.created', 'safety')).length).toBe(1);
  });
});

describe('importTeamsCsv: the sample file', () => {
  it('creates all eight teams from docs/samples/teams-import-sample.csv, quoted names included', async () => {
    const sample = readFileSync(join(__dirname, '../../docs/samples/teams-import-sample.csv'), 'utf8');
    const res = await importAs(admin, sample);
    expect(res.totals.rejected).toBe(0);
    expect(res.teamsCreated).toBe(8);
    const ids = (await db().query<{ id: string }>(`select id from public.teams order by id`)).map((t) => t.id);
    expect(ids).toEqual(TEAMS.map((t) => t.id).sort());
  });
});

describe('importTeamsCsv: people', () => {
  it('adds members, leads and the coordinator, creating accounts for new people with the matching role', async () => {
    const res = await importAs(
      admin,
      csv(
        `safety,${email('visitor-import')},,member`,
        'safety,new.lead@example.org,Asha Rao,lead',
        `safety,${email('faculty-import')},,coordinator`,
        `Registration & Helpdesk,${email('desk-import')},,`,
      ),
    );
    expect(res.totals).toEqual({ received: 4, added: 4, unchanged: 0, rejected: 0 });
    expect(res.teamsCreated).toBe(2);

    // A visitor listed as a member becomes a volunteer, the only role change the import makes.
    expect(await profile(visitor.uid)).toMatchObject({ role: 'volunteer', member_team_ids: ['safety'] });
    expect((await auditEntries('user.role_change', visitor.uid)).length).toBe(1);

    const created = await one<{ id: string }>(db(), `select id from auth.users where email = 'new.lead@example.org'`);
    expect(await profile(created!.id)).toMatchObject({ role: 'lead', lead_team_ids: ['safety'] });
    expect((await auditEntries('user.invited', created!.id)).length).toBe(1);

    expect(await profile(faculty.uid)).toMatchObject({ role: 'faculty', faculty_team_ids: ['safety'] });
    expect(await profile(desk.uid)).toMatchObject({ role: 'desk', member_team_ids: ['registration'] });
    expect(await row('teams', { id: 'safety' })).toMatchObject({
      memberUserIds: [visitor.uid],
      leadUserIds: [created!.id],
      facultyCoordinatorIds: [faculty.uid],
    });
  });

  it('changes nothing when the same file is imported again', async () => {
    const file = csv(
      `safety,${email('visitor-import')},,member`,
      `safety,${email('lead-import')},,lead`,
      `safety,${email('faculty-import')},,coordinator`,
    );
    await importAs(admin, file);
    const again = await importAs(admin, file);
    expect(again.teamsCreated).toBe(0);
    expect(again.totals).toEqual({ received: 3, added: 0, unchanged: 3, rejected: 0 });
  });

  it('refuses rows it must not apply, says why, and still applies the others', async () => {
    await importAs(admin, csv(`food,${email('faculty-import')},,coordinator`));
    const res = await importAs(
      admin,
      csv(
        'Catering,someone@example.org,Someone,member',
        `safety,${email('visitor-import')},,captain`,
        'safety,nobody@example.org,,member',
        'safety,not-an-email,X Y,member',
        `safety,${email('jury-import')},,member`,
        `safety,${email('admin-other')},,member`,
        `safety,${email('admin-import')},,member`,
        `safety,${email('desk-import')},,lead`,
        `food,${email('faculty-import-2')},,coordinator`,
        `safety,${email('lead-import')},,lead`,
      ),
    );
    expect(res.rows.map((r) => [r.row, r.outcome, r.message])).toEqual([
      [1, 'rejected', expect.stringMatching(/"Catering" is not one of the eight teams/)],
      [2, 'rejected', expect.stringMatching(/Position must be member, lead or coordinator/)],
      [3, 'rejected', expect.stringMatching(/name is needed to create/i)],
      [4, 'rejected', expect.stringMatching(/not a valid e-mail/)],
      [5, 'rejected', expect.stringMatching(/is a Jury Member; change their role in Users first/)],
      [6, 'rejected', expect.stringMatching(/is a Super Admin; change their role in Users first/)],
      [7, 'rejected', expect.stringMatching(/your own role/)],
      [8, 'rejected', expect.stringMatching(/is a Registration Desk; change their role in Users first/)],
      [9, 'rejected', expect.stringMatching(/already has a faculty coordinator/)],
      [10, 'added', null],
    ]);
    expect(await profile(juror.uid)).toMatchObject({ role: 'jury', member_team_ids: [] });
    expect(await profile(otherAdmin.uid)).toMatchObject({ role: 'super_admin' });
    expect(await one(db(), `select id from auth.users where email = 'someone@example.org'`)).toBeNull();
    expect(await row('teams', { id: 'food' })).toMatchObject({ facultyCoordinatorIds: [faculty.uid] });
  });
});

describe('importTeamsCsv: access and format', () => {
  it('is for Super Admin only', async () => {
    await expectError(importAs(lead, csv('safety,,,')), 'permission-denied');
    expect(await row('teams', { id: 'safety' })).toBeUndefined();
  });

  it('needs a team column', async () => {
    await expectError(importAs(admin, 'email,name\na@example.org,A'), 'invalid-argument', /team/);
  });
});
