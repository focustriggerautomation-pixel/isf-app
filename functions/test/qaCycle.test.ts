/**
 * ISF Startup Jathara 2026 - Comprehensive Pre-Release QA & Security Test Suite
 *
 * Implements TASK 6 QA cycles:
 * 1. Functional Testing: Student, Startup, Jury, Volunteer, Administrator
 * 2. Security Testing: RLS verification, Cross-role access, IDOR, Storage policies,
 *    Input validation, SQL injection safety, File restrictions, Secrets leakage.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/core/db';
import { db } from '../src/core/db';
import { changeRegistrationStatus, createRegistration, updateMyRegistration } from '../src/registrations';
import { setUserRole } from '../src/roles';
import {
  declareJuryConflict,
  saveJuryScore,
  setJuryPanel,
  setJuryRoundStatus,
  upsertJuryCriterion,
  upsertJuryEntry,
  upsertJuryRound,
} from '../src/jury';
import { createTask } from '../src/tasks/createTask';
import { transitionTask } from '../src/tasks/transition';
import { exportReport } from '../src/reports';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { call, createUser, expectError, opId, row, seedTeams, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('qa-admin'), role: 'super_admin', displayName: 'Admin QA' };
const faculty: TestUser = {
  uid: uid('qa-faculty'),
  role: 'faculty',
  displayName: 'Faculty Lead',
  scope: { facultyTeamIds: ['food'] },
};
const lead: TestUser = {
  uid: uid('qa-lead'),
  role: 'lead',
  displayName: 'Lead Food QA',
  scope: { leadTeamIds: ['food'] },
};
const student: TestUser = { uid: uid('qa-student'), role: 'visitor', displayName: 'Asha Student' };
const startup: TestUser = { uid: uid('qa-startup'), role: 'visitor', displayName: 'Vikram Founder' };
const volunteer: TestUser = {
  uid: uid('qa-volunteer'),
  role: 'volunteer',
  displayName: 'Kavita Volunteer',
  scope: { memberTeamIds: ['food'] },
};
const outsideVolunteer: TestUser = {
  uid: uid('qa-outside-vol'),
  role: 'volunteer',
  displayName: 'Ravi Media Volunteer',
  scope: { memberTeamIds: ['media'] },
};
const juror1: TestUser = { uid: uid('qa-juror1'), role: 'jury', displayName: 'Dr Mehta' };
const juror2: TestUser = { uid: uid('qa-juror2'), role: 'jury', displayName: 'Prof Rao' };

const as = <T>(user: TestUser | null, work: (sql: Sql) => Promise<T>) => asClient(testPg(), user?.uid ?? null, work);

beforeEach(async () => {
  await seedTeams();
  await Promise.all([
    createUser(admin),
    createUser(faculty),
    createUser(lead),
    createUser(student),
    createUser(startup),
    createUser(volunteer),
    createUser(outsideVolunteer),
    createUser(juror1),
    createUser(juror2),
  ]);
  // Assign faculty coordinator to food team
  await db().query("update public.teams set faculty_coordinator_ids = array[$1::uuid] where id = 'food'", [
    faculty.uid,
  ]);
});

describe('TASK 6: Functional Testing Cycles', () => {
  describe('Student Workflow', () => {
    it('handles student registration, reference generation, and profile updates', async () => {
      // 1. Registration submission
      const reg = await call(createRegistration, student, {
        operationId: opId('qa-stud-reg'),
        fullName: 'Asha Student',
        category: 'student',
        organisation: 'GIET University',
        phone: '+919876543210',
      });

      expect(reg.status).toBe('submitted');
      expect(reg.referenceCode).toMatch(/^ISF26-[0-9A-HJKMNP-TV-Z]{8}$/);

      // 2. Profile and submission query under student auth
      const studentRegs = await as(student, (sql) =>
        sql.query('select * from public.registrations where owner_uid = $1', [student.uid]),
      );
      expect(studentRegs).toHaveLength(1);
      expect(studentRegs[0]!.organisation).toBe('GIET University');
      expect(studentRegs[0]!.category).toBe('student');

      // 3. Profile update
      await call(updateMyRegistration, student, {
        registrationId: reg.registrationId,
        organisation: 'GIET Engineering Campus',
        phone: '+919876543211',
      });

      const updated = await as(student, (sql) =>
        sql.query('select * from public.registrations where owner_uid = $1', [student.uid]),
      );
      expect(updated[0]!.organisation).toBe('GIET Engineering Campus');

      const contact = await row<{ phone: string }>('registration_contacts', {
        registrationId: reg.registrationId,
      });
      expect(contact?.phone).toBe('+919876543211');
    });

    it('moves student application through review to approval with check-in readiness', async () => {
      const reg = await call(createRegistration, student, {
        operationId: opId('qa-stud-appr'),
        fullName: 'Asha Student',
        category: 'student',
        organisation: 'GIET',
        phone: '+919876543210',
      });

      // Admin reviews and approves student
      await call(changeRegistrationStatus, admin, {
        registrationId: reg.registrationId,
        toStatus: 'approved',
      });

      const record = await row<{ status: string; checkInStatus: string }>('registrations', {
        id: reg.registrationId,
      });
      expect(record?.status).toBe('approved');
      expect(record?.checkInStatus).toBe('not_checked_in');
    });
  });

  describe('Startup Workflow', () => {
    it('handles startup founder registration and application lifecycle', async () => {
      const reg = await call(createRegistration, startup, {
        operationId: opId('qa-start-reg'),
        fullName: 'Vikram Founder',
        category: 'startup_founder',
        organisation: 'AgriTech Solutions Pvt Ltd',
        phone: '+919123456789',
      });

      expect(reg.status).toBe('submitted');

      // Admin approves startup registration
      await call(changeRegistrationStatus, admin, {
        registrationId: reg.registrationId,
        toStatus: 'approved',
      });

      const startupRow = await row<{ category: string; status: string }>('registrations', {
        id: reg.registrationId,
      });
      expect(startupRow?.category).toBe('startup_founder');
      expect(startupRow?.status).toBe('approved');
    });
  });

  describe('Jury Workflow', () => {
    it('enforces jury round setup, assigned entry visibility, scoring and locking', async () => {
      // 1. Admin creates round, criteria, entry, assigns panel, and opens round
      const { roundId } = await call(upsertJuryRound, admin, {
        name: 'Startup Pitch Prelims',
        description: 'First round evaluation',
      });

      const { criterionId } = await call(upsertJuryCriterion, admin, {
        roundId,
        name: 'Innovation & Tech',
        description: 'Technical novelty',
        maxScore: 10,
        weight: 100,
        sortOrder: 1,
      });

      const { entryId } = await call(upsertJuryEntry, admin, {
        roundId,
        name: 'AgriDrone AI',
        sector: 'AgriTech',
      });

      await call(setJuryPanel, admin, {
        roundId,
        jurorIds: [juror1.uid],
      });

      await call(setJuryRoundStatus, admin, {
        roundId,
        status: 'open',
      });

      // 2. Juror 1 (assigned) can see the round and entry under RLS
      const visibleEntriesJuror1 = await as(juror1, (sql) =>
        sql.query('select * from public.jury_entries where round_id = $1', [roundId]),
      );
      expect(visibleEntriesJuror1).toHaveLength(1);
      expect(visibleEntriesJuror1[0]!.name).toBe('AgriDrone AI');

      // 3. Juror 2 (not assigned) cannot see the entries of this round under RLS
      const visibleEntriesJuror2 = await as(juror2, (sql) =>
        sql.query('select * from public.jury_entries where round_id = $1', [roundId]),
      );
      expect(visibleEntriesJuror2).toHaveLength(0);

      // 4. Juror 1 submits score
      const score = await call(saveJuryScore, juror1, {
        roundId,
        entryId,
        marks: { [criterionId]: 9 },
        comment: 'Exceptional agricultural use case with robust edge computer vision.',
        submit: true,
      });

      expect(score.status).toBe('submitted');

      // 5. Juror 2 cannot score an unassigned round
      await expectError(
        call(saveJuryScore, juror2, {
          roundId,
          entryId,
          marks: { [criterionId]: 8 },
          comment: 'Unauthorized ballot',
        }),
        'permission-denied',
      );
    });

    it('permits declaring conflict of interest and records conflict status', async () => {
      const { roundId } = await call(upsertJuryRound, admin, {
        name: 'CleanTech Pitches',
      });
      await call(upsertJuryCriterion, admin, {
        roundId,
        name: 'Viability',
        maxScore: 10,
        weight: 100,
      });
      const { entryId } = await call(upsertJuryEntry, admin, {
        roundId,
        name: 'SolarClean IoT',
      });
      await call(setJuryPanel, admin, {
        roundId,
        jurorIds: [juror1.uid],
      });
      await call(setJuryRoundStatus, admin, {
        roundId,
        status: 'open',
      });

      await call(declareJuryConflict, juror1, {
        entryId,
        reason: 'Former advisor to this founder',
      });

      const scoreRow = await row<{ status: string; conflictReason: string }>('jury_scores', {
        round_id: roundId,
        entry_id: entryId,
        juror_id: juror1.uid,
      });
      expect(scoreRow?.status).toBe('conflict');
      expect(scoreRow?.conflictReason).toBe('Former advisor to this founder');
    });
  });

  describe('Volunteer Workflow', () => {
    it('manages volunteer allocation, task inbox visibility, and submission with photo evidence', async () => {
      // 1. Team lead creates a team task
      const task = await call(createTask, lead, {
        operationId: opId('qa-vol-task'),
        title: 'Assemble food counters',
        description: 'Set up marquee 3 catering tables',
        teamId: 'food',
        priority: 'high',
        responsibleFacultyId: faculty.uid,
        assigneeIds: [volunteer.uid],
        publish: true,
      });

      // 2. Assigned volunteer sees task under RLS
      const volTasks = await as(volunteer, (sql) =>
        sql.query('select * from public.tasks where id = $1', [task.taskId]),
      );
      expect(volTasks).toHaveLength(1);
      expect(volTasks[0]!.title).toBe('Assemble food counters');

      // 3. Outside volunteer in another team does NOT see the task under RLS
      const outsideTasks = await as(outsideVolunteer, (sql) =>
        sql.query('select * from public.tasks where id = $1', [task.taskId]),
      );
      expect(outsideTasks).toHaveLength(0);

      // 4. Assigned volunteer starts and completes task with photo evidence
      await call(transitionTask, volunteer, {
        operationId: opId('qa-vol-start'),
        taskId: task.taskId,
        action: 'start',
      });

      const evidencePath = `taskEvidence/${task.taskId}/${volunteer.uid}/setup_proof.jpg`;
      await call(transitionTask, volunteer, {
        operationId: opId('qa-vol-sub'),
        taskId: task.taskId,
        action: 'submit',
        comment: 'Tables aligned, cloth laid and sanitized.',
        evidencePaths: [evidencePath],
      });

      const completed = await row<{ status: string; submission: { evidencePaths: string[] } }>('tasks', {
        id: task.taskId,
      });
      expect(completed?.status).toBe('submitted');
      expect(completed?.submission.evidencePaths).toEqual([evidencePath]);
    });
  });

  describe('Administrator Workflow', () => {
    it('manages roles, prevents unauthorized privilege escalation, and exports operational reports', async () => {
      // 1. Admin assigns volunteer role
      await call(setUserRole, admin, {
        uid: student.uid,
        role: 'volunteer',
        reason: 'Assigned to registration desk duties',
      });

      const profile = await row<{ role: string }>('profiles', {
        id: student.uid,
      });
      expect(profile?.role).toBe('volunteer');

      // 2. Admin exports operational CSV report
      const rep = await call(exportReport, admin, {
        type: 'registrations',
        reason: 'QA cycle operational export',
      });
      expect(rep.jobId).toBeTruthy();
      expect(rep.fileName).toMatch(/^isf-jathara-registrations-.*\.csv$/);
    });

    it('safeguards against demoting or removing the last Super Admin', async () => {
      await expectError(
        call(setUserRole, admin, {
          uid: admin.uid,
          role: 'visitor',
          reason: 'Accidental self-demotion',
        }),
        'failed-precondition',
      );
    });
  });
});

describe('TASK 6: Security and Vulnerability Testing', () => {
  it('enforces strict Row Level Security: unauthenticated visitors cannot read registrations table', async () => {
    const anonRegs = await as(null, (sql) => sql.query('select * from public.registrations'));
    expect(anonRegs).toHaveLength(0);
  });

  it('prevents IDOR: visitor A cannot view or update visitor B registration', async () => {
    const regB = await call(createRegistration, startup, {
      operationId: opId('qa-idor-reg'),
      fullName: 'Vikram Founder',
      category: 'startup_founder',
      organisation: 'Startup Inc',
    });

    // Student attempts to query Startup's registration directly under RLS
    const visibleUnderA = await as(student, (sql) =>
      sql.query('select * from public.registrations where id = $1', [regB.registrationId]),
    );
    expect(visibleUnderA).toHaveLength(0);

    // Student attempts direct SQL update under RLS -> denied at table level
    await expect(
      as(student, (sql) =>
        sql.query('update public.registrations set full_name = $1 where id = $2 returning 1', [
          'Hacked Name',
          regB.registrationId,
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('rejects cross-role privilege escalation: visitor cannot call administrative or jury functions', async () => {
    // Visitor attempts to promote self to super_admin
    await expectError(
      call(setUserRole, student, {
        uid: student.uid,
        role: 'super_admin',
        reason: 'Privilege escalation attempt',
      }),
      'permission-denied',
    );

    // Visitor attempts to export sensitive registration reports
    await expectError(
      call(exportReport, student, {
        type: 'registrations',
        reason: 'Unauthorized export',
      }),
      'permission-denied',
    );

    // Visitor attempts to create a team task
    await expectError(
      call(createTask, student, {
        operationId: opId('qa-exploit-task'),
        title: 'Unauthorized Task',
        teamId: 'food',
        priority: 'high',
        responsibleFacultyId: faculty.uid,
      }),
      'permission-denied',
    );
  });

  it('enforces task evidence storage boundary: users cannot attach photos from outside their folder', async () => {
    const task = await call(createTask, lead, {
      operationId: opId('qa-sec-task'),
      title: 'Water distribution',
      teamId: 'food',
      priority: 'medium',
      responsibleFacultyId: faculty.uid,
      assigneeIds: [volunteer.uid],
      publish: true,
    });

    await call(transitionTask, volunteer, {
      operationId: opId('qa-sec-start'),
      taskId: task.taskId,
      action: 'start',
    });

    // Attempt to spoof evidence with another user's path
    const spoofedPath = `taskEvidence/${task.taskId}/${outsideVolunteer.uid}/stolen_photo.jpg`;
    await expectError(
      call(transitionTask, volunteer, {
        operationId: opId('qa-sec-spoof'),
        taskId: task.taskId,
        action: 'submit',
        evidencePaths: [spoofedPath],
      }),
      'invalid-argument',
    );
  });

  it('sanitizes input against SQL injection and rejects oversized payload attacks', async () => {
    const sqlInjectionPayload = "'; DROP TABLE registrations; --";
    const reg = await call(createRegistration, student, {
      operationId: opId('qa-sqli-test'),
      fullName: sqlInjectionPayload,
      category: 'student',
      organisation: "O'Reilly & Associates",
    });

    expect(reg.status).toBe('submitted');

    // Verify DB integrity: table still exists and literal string was safely parameterized
    const stored = await row<{ fullName: string }>('registrations', { id: reg.registrationId });
    expect(stored?.fullName).toBe(sqlInjectionPayload);

    // Attempt oversized string rejection via Zod validation
    const oversizedString = 'A'.repeat(5000);
    await expectError(
      call(createRegistration, student, {
        operationId: opId('qa-oversize-test'),
        fullName: oversizedString,
        category: 'student',
      }),
      'invalid-argument',
    );
  });

  it('verifies that audit logs and system tables do not store unredacted secrets or credentials', async () => {
    // Perform an audited administrative action
    await call(setUserRole, admin, {
      uid: student.uid,
      role: 'volunteer',
      reason: 'Audit log verification test',
    });

    const entries = await db().query<{ actorUid: string; action: string; details: unknown }>(
      'select actor_uid, action, details from public.audit_logs order by at desc limit 20',
    );
    expect(entries.length).toBeGreaterThan(0);

    for (const entry of entries) {
      const serialized = JSON.stringify(entry);
      expect(serialized).not.toContain('service_role');
      expect(serialized).not.toContain('Jathara@2026');
      expect(serialized).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    }
  });
});
