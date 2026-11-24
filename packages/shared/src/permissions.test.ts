import { describe, expect, it } from 'vitest';
import { CAPABILITY_ROLES, ROLES } from './constants';
import {
  type Actor,
  can,
  canAssignVisitors,
  canManageTeamTasks,
  canReviewTask,
  canRecordAttendanceFor,
  PERMISSION_MATRIX,
  RESOURCES,
} from './permissions';
import { evaluateAssistanceAction } from './stateMachines/assistance';

const actor = (role: Actor['role'], over: Partial<Actor> = {}): Actor => ({
  uid: `${role}-1`,
  role,
  caps: [],
  scope: { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: [] },
  ...over,
});

describe('permission matrix', () => {
  it('defines every resource for every role', () => {
    for (const resource of RESOURCES) {
      for (const role of ROLES) {
        expect(PERMISSION_MATRIX[resource][role]).toBeDefined();
      }
    }
  });

  it('reserves roles and audit to Super Admin', () => {
    for (const role of ROLES.filter((r) => r !== 'super_admin')) {
      expect(can(actor(role), 'rolesPermissions', 'R')).toBe(false);
      expect(can(actor(role), 'rolesPermissions', 'U')).toBe(false);
      expect(can(actor(role), 'auditHistory', 'R')).toBe(false);
    }
    expect(can(actor('super_admin'), 'rolesPermissions', 'U')).toBe(true);
    expect(can(actor('super_admin'), 'auditHistory', 'R')).toBe(true);
    expect(can(actor('super_admin'), 'auditHistory', 'U')).toBe(false);
  });

  it('gives visitors no access to other registrations', () => {
    expect(can(actor('visitor'), 'registrations', 'R')).toBe(false);
    expect(can(actor('visitor'), 'ownRegistration', 'R')).toBe(true);
  });

  it('lets every registration desk account assign volunteers (owner decision, 24 Nov 2026)', () => {
    expect(canAssignVisitors(actor('desk'))).toBe(true);
    expect(canAssignVisitors(actor('super_admin'))).toBe(true);
    expect(canAssignVisitors(actor('volunteer', { caps: ['assignVisitors'] }))).toBe(false);
    expect(canAssignVisitors(actor('lead'))).toBe(false);
    // The old per-person grant is no longer offered: it would be a toggle that changes nothing.
    expect(CAPABILITY_ROLES.assignVisitors).toEqual([]);
  });

  it('restricts leads to their own teams', () => {
    const lead = actor('lead', { scope: { memberTeamIds: [], leadTeamIds: ['food'], facultyTeamIds: [] } });
    expect(canManageTeamTasks(lead, 'food')).toBe(true);
    expect(canManageTeamTasks(lead, 'media')).toBe(false);
  });

  it('decides task reviewers', () => {
    const task = { teamId: 'food', assigneeIds: ['v'], responsibleFacultyId: 'faculty-1' };
    expect(canReviewTask(actor('faculty'), task)).toBe(true);
    expect(canReviewTask(actor('faculty', { uid: 'faculty-2' }), task)).toBe(false);
    expect(canReviewTask(actor('volunteer', { uid: 'v' }), task)).toBe(false);
  });

  it('lets users record only their own attendance unless supervising', () => {
    const vol = actor('volunteer');
    expect(canRecordAttendanceFor(vol, 'food', vol.uid)).toBe(true);
    expect(canRecordAttendanceFor(vol, 'food', 'someone-else')).toBe(false);
    // A former volunteer (now a visitor) still listed on a shift cannot record it.
    const former = actor('visitor', { uid: vol.uid });
    expect(canRecordAttendanceFor(former, 'food', former.uid)).toBe(false);
  });
});

describe('assistance state machine', () => {
  const req = {
    status: 'open' as const,
    requesterUid: 'visitor-1',
    teamId: 'food',
    assignedVolunteerId: 'volunteer-1',
    escalatedToFacultyId: null,
  };

  it('lets the assigned volunteer acknowledge and resolve', () => {
    expect(evaluateAssistanceAction(req, 'acknowledge', actor('volunteer'))).toEqual({ ok: true, to: 'acknowledged' });
    expect(evaluateAssistanceAction(req, 'resolve', actor('volunteer'))).toEqual({ ok: true, to: 'resolved' });
  });

  it('stops other volunteers and the requester from handling', () => {
    expect(evaluateAssistanceAction(req, 'resolve', actor('volunteer', { uid: 'volunteer-2' }))).toMatchObject({
      code: 'forbidden',
    });
    expect(evaluateAssistanceAction(req, 'resolve', actor('visitor'))).toMatchObject({ code: 'forbidden' });
    expect(evaluateAssistanceAction(req, 'cancel', actor('visitor'))).toEqual({ ok: true, to: 'cancelled' });
  });

  it('a demoted volunteer keeps no handling rights (§17.3)', () => {
    expect(evaluateAssistanceAction(req, 'resolve', actor('visitor', { uid: 'volunteer-1' }))).toMatchObject({
      code: 'forbidden',
    });
  });

  it('routes helpdesk requests to desk staff', () => {
    expect(
      evaluateAssistanceAction({ ...req, teamId: 'registration', assignedVolunteerId: null }, 'start', actor('desk')),
    ).toEqual({
      ok: true,
      to: 'in_progress',
    });
    expect(evaluateAssistanceAction(req, 'start', actor('desk'))).toMatchObject({ code: 'forbidden' });
  });
});
