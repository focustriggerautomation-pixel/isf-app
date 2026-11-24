import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TEAMS } from '@isf/shared';
import { describe, expect, it } from 'vitest';
import { db } from '../src/core/db';
import { createTask } from '../src/tasks';
import { createTestDatabase } from './support/testDb';
import { call, createUser, expectError, opId, row, uid, type TestUser } from './helpers';
import { testPg } from './support/setup';

// The live project was set up from the migrations only; the development seed (the only other
// place teams were created) refuses production. So it had no team rows and "New task" failed.
const MIGRATION = join(__dirname, '../../supabase/migrations/20261124000000_operational_teams.sql');
const admin: TestUser = { uid: uid('admin-teams'), role: 'super_admin' };

describe('operational teams migration', () => {
  it('a database built from the migrations has the eight operational teams', async () => {
    const pg = await createTestDatabase();
    try {
      const res = await pg.query<{ id: string; name: string }>(`select id, name from public.teams order by id`);
      expect(res.rows).toEqual(
        [...TEAMS].map((t) => ({ id: t.id, name: t.name })).sort((a, b) => (a.id < b.id ? -1 : 1)),
      );
    } finally {
      await pg.close();
    }
  });

  it('on a database with no teams, a Super Admin can create a task once it is applied', async () => {
    // State of the live project before the fix: migrations applied, no team rows.
    await createUser(admin);
    const newTask = () =>
      call(createTask, admin, { operationId: opId('t'), teamId: 'safety', title: 'Ghee khatam', priority: 'medium' });
    await expectError(newTask(), 'not-found', /Team not found/);

    await testPg().exec(readFileSync(MIGRATION, 'utf8'));
    const res = await newTask();
    expect(await row('tasks', { id: res.taskId })).toMatchObject({ teamId: 'safety', title: 'Ghee khatam' });
  });

  it('running it again never changes an existing team', async () => {
    await testPg().exec(readFileSync(MIGRATION, 'utf8'));
    await db().query(
      `update public.teams set name = 'Renamed', lead_user_ids = array[$1::uuid], leads_can_approve_tasks = true
       where id = 'media'`,
      [admin.uid],
    );
    await testPg().exec(readFileSync(MIGRATION, 'utf8'));
    expect(await row('teams', { id: 'media' })).toMatchObject({
      name: 'Renamed',
      leadUserIds: [admin.uid],
      leadsCanApproveTasks: true,
    });
  });
});
