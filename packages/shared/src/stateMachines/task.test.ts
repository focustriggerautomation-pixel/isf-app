import { describe, expect, it } from 'vitest';
import type { TaskStatus } from '../constants';
import type { Actor } from '../permissions';
import { availableTaskActions, evaluateTaskAction, type TaskStateView } from './task';

const actor = (over: Partial<Actor> & Pick<Actor, 'uid' | 'role'>): Actor => ({
  caps: [],
  scope: { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: [] },
  ...over,
});

const volunteer = actor({
  uid: 'vol1',
  role: 'volunteer',
  scope: { memberTeamIds: ['food'], leadTeamIds: [], facultyTeamIds: [] },
});
const otherVolunteer = actor({ uid: 'vol2', role: 'volunteer' });
const lead = actor({
  uid: 'lead1',
  role: 'lead',
  scope: { memberTeamIds: [], leadTeamIds: ['food'], facultyTeamIds: [] },
});
const approvingLead = { ...lead, caps: ['approveTasks' as const] };
const otherLead = actor({
  uid: 'lead2',
  role: 'lead',
  scope: { memberTeamIds: [], leadTeamIds: ['media'], facultyTeamIds: [] },
});
const faculty = actor({ uid: 'fac1', role: 'faculty' });
const teamFaculty = actor({
  uid: 'fac2',
  role: 'faculty',
  scope: { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: ['food'] },
});
const admin = actor({ uid: 'admin', role: 'super_admin' });

const task = (status: TaskStatus, over: Partial<TaskStateView> = {}): TaskStateView => ({
  status,
  teamId: 'food',
  assigneeIds: ['vol1'],
  responsibleFacultyId: 'fac1',
  requiresAcknowledgement: false,
  requiresReview: true,
  ...over,
});

describe('task state machine', () => {
  it('walks the happy path with review', () => {
    expect(evaluateTaskAction(task('draft'), 'publish', lead)).toEqual({ ok: true, to: 'assigned' });
    expect(evaluateTaskAction(task('assigned'), 'start', volunteer)).toEqual({ ok: true, to: 'in_progress' });
    expect(evaluateTaskAction(task('in_progress'), 'submit', volunteer, 'All tables set')).toEqual({
      ok: true,
      to: 'submitted',
    });
    expect(evaluateTaskAction(task('submitted'), 'approve', faculty)).toEqual({ ok: true, to: 'completed' });
  });

  it('requires acknowledgement first when configured', () => {
    const t = task('assigned', { requiresAcknowledgement: true });
    expect(evaluateTaskAction(t, 'start', volunteer)).toMatchObject({ ok: false, code: 'precondition_failed' });
    expect(evaluateTaskAction(t, 'acknowledge', volunteer)).toEqual({ ok: true, to: 'accepted' });
    expect(evaluateTaskAction({ ...t, status: 'accepted' }, 'start', volunteer)).toEqual({
      ok: true,
      to: 'in_progress',
    });
  });

  it('completes directly only when review is not required', () => {
    expect(evaluateTaskAction(task('in_progress'), 'complete', volunteer)).toMatchObject({ ok: false });
    expect(evaluateTaskAction(task('in_progress', { requiresReview: false }), 'complete', volunteer)).toEqual({
      ok: true,
      to: 'completed',
    });
    expect(
      evaluateTaskAction(task('in_progress', { requiresReview: false }), 'submit', volunteer, 'done'),
    ).toMatchObject({ ok: false, code: 'precondition_failed' });
  });

  it.each([
    ['draft', 'start'],
    ['assigned', 'submit'],
    ['completed', 'start'],
    ['cancelled', 'unblock'],
    ['submitted', 'block'],
    ['in_progress', 'approve'],
    ['completed', 'cancel'],
  ] as const)('rejects invalid transition %s → %s', (status, action) => {
    const result = evaluateTaskAction(task(status), action, admin, 'some reason');
    expect(result.ok).toBe(false);
  });

  it('a former volunteer (now a visitor) cannot act on tasks still listing them', () => {
    const demoted = actor({ uid: 'vol1', role: 'visitor' });
    expect(evaluateTaskAction(task('assigned'), 'start', demoted)).toMatchObject({ code: 'forbidden' });
  });

  it('rejects actions by unrelated users', () => {
    expect(evaluateTaskAction(task('assigned'), 'start', otherVolunteer)).toMatchObject({ code: 'forbidden' });
    expect(evaluateTaskAction(task('draft'), 'publish', otherLead)).toMatchObject({ code: 'forbidden' });
    expect(evaluateTaskAction(task('in_progress'), 'cancel', otherLead, 'not needed')).toMatchObject({
      code: 'forbidden',
    });
    expect(evaluateTaskAction(task('draft'), 'publish', volunteer)).toMatchObject({ code: 'forbidden' });
  });

  it('requires reasons for block, submit, request_changes and cancel', () => {
    expect(evaluateTaskAction(task('in_progress'), 'block', volunteer)).toMatchObject({ code: 'reason_required' });
    expect(evaluateTaskAction(task('in_progress'), 'block', volunteer, 'No chairs')).toEqual({
      ok: true,
      to: 'blocked',
    });
    expect(evaluateTaskAction(task('submitted'), 'request_changes', faculty)).toMatchObject({
      code: 'reason_required',
    });
    expect(evaluateTaskAction(task('assigned'), 'cancel', admin)).toMatchObject({ code: 'reason_required' });
  });

  it('only lets leads approve with the approveTasks capability', () => {
    expect(evaluateTaskAction(task('submitted'), 'approve', lead)).toMatchObject({ code: 'forbidden' });
    expect(evaluateTaskAction(task('submitted'), 'approve', approvingLead)).toEqual({ ok: true, to: 'completed' });
  });

  it('lets team faculty review even when not the responsible coordinator', () => {
    expect(evaluateTaskAction(task('submitted'), 'approve', teamFaculty)).toEqual({ ok: true, to: 'completed' });
    expect(evaluateTaskAction(task('submitted', { teamId: 'media' }), 'approve', teamFaculty)).toMatchObject({
      code: 'forbidden',
    });
  });

  it('cannot publish without assignees or a responsible coordinator', () => {
    expect(evaluateTaskAction(task('draft', { assigneeIds: [] }), 'publish', admin)).toMatchObject({
      code: 'precondition_failed',
    });
    expect(evaluateTaskAction(task('draft', { responsibleFacultyId: null }), 'publish', admin)).toMatchObject({
      code: 'precondition_failed',
    });
  });

  it('lists available actions per actor', () => {
    expect(availableTaskActions(task('in_progress'), volunteer).sort()).toEqual(['block', 'submit']);
    expect(availableTaskActions(task('submitted'), faculty).sort()).toEqual(['approve', 'request_changes']);
    expect(availableTaskActions(task('blocked'), lead).sort()).toEqual(['cancel', 'unblock']);
    expect(availableTaskActions(task('completed'), admin)).toEqual([]);
  });
});
