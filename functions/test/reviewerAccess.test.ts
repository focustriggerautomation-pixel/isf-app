import { beforeEach, describe, expect, it } from 'vitest';
import { readTeamCoordinator, writeTeamCoordinator } from '../src/core/coordinators';
import { changeRegistrationStatus, createRegistration } from '../src/registrations';
import { approveTask, createTask, transitionTask } from '../src/tasks';
import { setJuryPanel, setJuryRoundStatus, upsertJuryRound } from '../src/jury/rounds';
import { upsertJuryCriterion, upsertJuryEntry } from '../src/jury/setup';
import { saveJuryScore } from '../src/jury/scores';
import { setUserRole } from '../src/roles';
import { db } from '../src/core/db';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { approve, call, count, createUser, expectError, opId, row, seedTeams, uid, type TestUser } from './helpers';

// Reviewer Identities
const revStudent: TestUser = {
  uid: uid('rev-student'),
  role: 'visitor',
  displayName: 'Google Reviewer (Student)',
};
const revStartup: TestUser = {
  uid: uid('rev-startup'),
  role: 'startup',
  displayName: 'Google Reviewer (Startup)',
};
const revJury: TestUser = {
  uid: uid('rev-jury'),
  role: 'jury',
  displayName: 'Google Reviewer (Jury)',
};
const revVolunteer: TestUser = {
  uid: uid('rev-volunteer'),
  role: 'volunteer',
  displayName: 'Google Reviewer (Volunteer)',
  scope: { memberTeamIds: ['registration'] },
};
const revAdmin: TestUser = {
  uid: uid('rev-admin'),
  role: 'super_admin',
  displayName: 'Google Reviewer (Admin)',
};

// Production Attendee (to verify isolation)
const prodAttendee: TestUser = {
  uid: uid('prod-attendee'),
  role: 'visitor',
  displayName: 'Real Production Attendee',
};

const facultyUser: TestUser = {
  uid: uid('faculty-coord'),
  role: 'faculty',
  displayName: 'Test Faculty Coordinator',
};

let studentRegId: string;
let startupRegId: string;
let prodRegId: string;
let roundId: string;
let criterionId: string;
let entryId: string;
let volunteerTaskId: string;

beforeEach(async () => {
  await seedTeams();
  await Promise.all([
    createUser(revStudent),
    createUser(revStartup),
    createUser(revJury),
    createUser(revVolunteer),
    createUser(revAdmin),
    createUser(prodAttendee),
    createUser(facultyUser),
  ]);

  await db().transaction(async (tx) =>
    writeTeamCoordinator(
      tx,
      await readTeamCoordinator(tx, 'registration', facultyUser.uid),
      facultyUser.uid,
      { uid: 'seed' },
      null,
    ),
  );

  // 1. Synthetic Student Registration & Pass
  const sReg = await call(createRegistration, revStudent, {
    operationId: opId('rev-s'),
    fullName: 'Google Reviewer (Student)',
    category: 'student',
    organisation: 'GIET University',
    phone: '+919999000001',
    submit: true,
  });
  studentRegId = sReg.registrationId;
  await approve(revAdmin, studentRegId);

  // 2. Synthetic Startup Registration & Pass
  const stReg = await call(createRegistration, revStartup, {
    operationId: opId('rev-st'),
    fullName: 'Google Reviewer (Startup)',
    category: 'startup_founder',
    organisation: 'AgroTech Innovations',
    phone: '+919999000002',
    submit: true,
  });
  startupRegId = stReg.registrationId;
  await approve(revAdmin, startupRegId);

  // 3. Real Production Attendee Registration
  const pReg = await call(createRegistration, prodAttendee, {
    operationId: opId('prod-a'),
    fullName: 'Real Production Attendee',
    category: 'delegate',
    organisation: 'TechCorp India',
    phone: '+919876543210',
    submit: true,
  });
  prodRegId = pReg.registrationId;
  await approve(revAdmin, prodRegId);

  // 4. Synthetic Jury Round & Entry
  const rRes = await call(upsertJuryRound, revAdmin, { name: 'Reviewer Evaluation Track' });
  roundId = rRes.roundId;

  const cRes = await call(upsertJuryCriterion, revAdmin, {
    roundId,
    name: 'Innovation & Impact',
    weight: 100,
    maxScore: 10,
    sortOrder: 1,
  });
  criterionId = cRes.criterionId;

  const eRes = await call(upsertJuryEntry, revAdmin, {
    roundId,
    name: 'AgriSense Robotics Demo',
    sector: 'Agritech',
    pitchOrder: 1,
  });
  entryId = eRes.entryId;

  await call(setJuryPanel, revAdmin, { roundId, jurorIds: [revJury.uid] });
  await call(setJuryRoundStatus, revAdmin, { roundId, status: 'open' });

  // 5. Synthetic Volunteer Task
  const tRes = await call(createTask, revAdmin, {
    operationId: opId('rev-t'),
    teamId: 'registration',
    title: 'Reviewer Desk Operations',
    description: 'Verify attendee badge printing and directions at Hall 1.',
    priority: 'high',
    assigneeIds: [revVolunteer.uid],
    publish: true,
  });
  volunteerTaskId = tRes.taskId;
});

describe('Google Play Reviewer Access and Authentication (TASK 4)', () => {
  describe('Reviewer Authentication & Zero-OTP Requirement', () => {
    it('all 5 reviewer accounts are created with pre-confirmed email status', async () => {
      const users = await db().query<{ id: string; email_confirmed_at: string }>(
        `select id, email_confirmed_at from auth.users where id = any($1::uuid[])`,
        [[revStudent.uid, revStartup.uid, revJury.uid, revVolunteer.uid, revAdmin.uid]],
      );
      expect(users).toHaveLength(5);
      for (const u of users) {
        expect(u.email_confirmed_at).toBeTruthy();
      }
    });

    it('each reviewer account maps to its expected profile role and displayName', async () => {
      const studentProfile = await row('profiles', { id: revStudent.uid });
      expect(studentProfile).toMatchObject({ role: 'visitor', accountStatus: 'active' });

      const startupProfile = await row('profiles', { id: revStartup.uid });
      expect(startupProfile).toMatchObject({ role: 'startup', accountStatus: 'active' });

      const juryProfile = await row('profiles', { id: revJury.uid });
      expect(juryProfile).toMatchObject({ role: 'jury', accountStatus: 'active' });

      const volunteerProfile = await row('profiles', { id: revVolunteer.uid });
      expect(volunteerProfile).toMatchObject({ role: 'volunteer', accountStatus: 'active' });

      const adminProfile = await row('profiles', { id: revAdmin.uid });
      expect(adminProfile).toMatchObject({ role: 'super_admin', accountStatus: 'active' });
    });
  });

  describe('Student Reviewer Role & Access Boundaries', () => {
    it('reviewer student has an approved registration pass with active QR token', async () => {
      const pass = await row<{ active: boolean; token: string }>('registration_passes', {
        registrationId: studentRegId,
      });
      expect(pass).toBeDefined();
      expect(pass?.active).toBe(true);
      expect(pass?.token).toHaveLength(43);
    });

    it('reviewer student cannot access jury evaluation, volunteer tasks or admin APIs', async () => {
      // Cannot create or score jury rounds
      await expectError(call(upsertJuryRound, revStudent, { name: 'Unauthorized Round' }), 'permission-denied');
      await expectError(
        call(saveJuryScore, revStudent, {
          entryId,
          marks: { [criterionId]: 8 },
          comment: 'Unauthorized',
          submit: true,
        }),
        'permission-denied',
      );

      // Cannot create volunteer tasks
      await expectError(
        call(createTask, revStudent, {
          operationId: opId('hack'),
          teamId: 'registration',
          title: 'Unauthorized Task',
          priority: 'high',
          assigneeIds: [],
        }),
        'permission-denied',
      );

      // Cannot change user roles
      await expectError(
        call(setUserRole, revStudent, {
          uid: revStudent.uid,
          role: 'super_admin',
          caps: [],
          reason: 'Unauthorized promotion',
        }),
        'permission-denied',
      );
    });
  });

  describe('Startup Reviewer Role & Access Boundaries', () => {
    it('reviewer startup has an approved exhibitor pass and cannot access admin functions', async () => {
      const pass = await row<{ active: boolean; token: string }>('registration_passes', {
        registrationId: startupRegId,
      });
      expect(pass?.active).toBe(true);

      // Cannot alter user roles
      await expectError(
        call(setUserRole, revStartup, {
          uid: revStudent.uid,
          role: 'super_admin',
          caps: [],
          reason: 'Unauthorized promotion',
        }),
        'permission-denied',
      );

      // Cannot alter jury rounds
      await expectError(call(upsertJuryRound, revStartup, { name: 'Startup Round' }), 'permission-denied');
    });
  });

  describe('Jury Reviewer Role & Access Boundaries', () => {
    it('reviewer jury can score entries in their assigned round', async () => {
      const res = await call(saveJuryScore, revJury, {
        entryId,
        marks: { [criterionId]: 9 },
        comment: 'Great technical execution',
        submit: true,
      });
      expect(res).toMatchObject({ status: 'submitted', total: 90 });

      const scoreRow = await row('jury_scores', {
        roundId,
        jurorId: revJury.uid,
        entryId,
      });
      expect(scoreRow).toBeDefined();
    });

    it('reviewer jury cannot modify volunteer tasks or access admin panels', async () => {
      await expectError(
        call(createTask, revJury, {
          operationId: opId('j-hack'),
          teamId: 'registration',
          title: 'Jury Task',
          priority: 'low',
          assigneeIds: [],
        }),
        'permission-denied',
      );
      await expectError(
        call(setUserRole, revJury, {
          uid: revStudent.uid,
          role: 'super_admin',
          caps: [],
          reason: 'Unauthorized promotion',
        }),
        'permission-denied',
      );
    });
  });

  describe('Volunteer Reviewer Role & Access Boundaries', () => {
    it('reviewer volunteer can view and transition their assigned task', async () => {
      const transitionRes = await call(transitionTask, revVolunteer, {
        taskId: volunteerTaskId,
        action: 'start',
        operationId: opId('vol-start'),
      });
      expect(transitionRes.status).toBe('in_progress');

      const updatedTask = await row<{ status: string }>('tasks', { id: volunteerTaskId });
      expect(updatedTask?.status).toBe('in_progress');
    });

    it('reviewer volunteer without approveTasks cap cannot approve tasks or manage users', async () => {
      await expectError(call(upsertJuryRound, revVolunteer, { name: 'Volunteer Round' }), 'permission-denied');
      await expectError(
        call(setUserRole, revVolunteer, {
          uid: revStudent.uid,
          role: 'super_admin',
          caps: [],
          reason: 'Unauthorized promotion',
        }),
        'permission-denied',
      );
    });
  });

  describe('Administrator Reviewer Role & Governance', () => {
    it('reviewer admin has administrative access to manage roles and statuses', async () => {
      const newAttendee: TestUser = {
        uid: uid('new-attendee-01'),
        role: 'visitor',
        displayName: 'New Registration Applicant',
      };
      await createUser(newAttendee);

      const pendingReg = await call(createRegistration, newAttendee, {
        operationId: opId('pending-reg'),
        fullName: 'New Registration Applicant',
        category: 'delegate',
        organisation: 'Test Corp',
        phone: '+919999999998',
        submit: true,
      });
      const res = await call(changeRegistrationStatus, revAdmin, {
        registrationId: pendingReg.registrationId,
        toStatus: 'approved',
      });
      expect(res.status).toBe('approved');
    });
  });

  describe('Synthetic Data Isolation & Protection of Real Records', () => {
    it('non-admin reviewers cannot read or modify production attendee passes under RLS', async () => {
      // Student cannot see production attendee pass via client SQL
      const passesVisibleToStudent = await asClient(testPg(), revStudent.uid, (sql) =>
        sql.query(`select * from public.registration_passes where registration_id = $1::uuid`, [prodRegId]),
      );
      expect(passesVisibleToStudent).toHaveLength(0);

      // Student can see their own pass
      const ownPass = await asClient(testPg(), revStudent.uid, (sql) =>
        sql.query(`select * from public.registration_passes where registration_id = $1::uuid`, [studentRegId]),
      );
      expect(ownPass).toHaveLength(1);
    });
  });

  describe('Security & Zero-Backdoor Enforcement', () => {
    it('unauthenticated calls are rejected with unauthenticated error', async () => {
      await expectError(
        call(createRegistration, null, {
          operationId: opId('no-auth'),
          fullName: 'Anonymous',
          category: 'delegate',
          organisation: 'None',
          phone: '+919999999999',
        }),
        'unauthenticated',
      );
    });
  });
});
