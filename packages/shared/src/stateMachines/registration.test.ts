import { describe, expect, it } from 'vitest';
import { allowedRegistrationTargets, checkRegistrationTransition, mapSourceStatus } from './registration';
import { evaluateCheckIn, evaluateReverseCheckIn } from './checkin';

describe('registration state machine', () => {
  it('allows the admin review path', () => {
    expect(
      checkRegistrationTransition({
        from: 'submitted',
        to: 'under_review',
        actor: 'super_admin',
        checkInStatus: 'not_checked_in',
      }),
    ).toEqual({ ok: true });
    expect(
      checkRegistrationTransition({
        from: 'under_review',
        to: 'approved',
        actor: 'super_admin',
        checkInStatus: 'not_checked_in',
      }),
    ).toEqual({ ok: true });
  });

  it('requires a reason to reject', () => {
    expect(
      checkRegistrationTransition({
        from: 'submitted',
        to: 'rejected',
        actor: 'super_admin',
        checkInStatus: 'not_checked_in',
      }),
    ).toMatchObject({ ok: false, code: 'reason_required' });
    expect(
      checkRegistrationTransition({
        from: 'submitted',
        to: 'rejected',
        actor: 'super_admin',
        reason: 'Duplicate of another record',
        checkInStatus: 'not_checked_in',
      }),
    ).toEqual({ ok: true });
  });

  it('never lets the owner approve themselves', () => {
    expect(
      checkRegistrationTransition({
        from: 'submitted',
        to: 'approved',
        actor: 'owner',
        checkInStatus: 'not_checked_in',
      }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('lets the owner submit a draft and cancel', () => {
    expect(allowedRegistrationTargets('draft', 'owner')).toEqual(['submitted', 'cancelled']);
    expect(allowedRegistrationTargets('approved', 'owner')).toEqual(['cancelled']);
    expect(allowedRegistrationTargets('cancelled', 'owner')).toEqual([]);
  });

  it('treats cancelled as terminal', () => {
    expect(allowedRegistrationTargets('cancelled', 'super_admin')).toEqual([]);
  });

  it('blocks cancelling a checked-in registration', () => {
    expect(
      checkRegistrationTransition({ from: 'approved', to: 'cancelled', actor: 'owner', checkInStatus: 'checked_in' }),
    ).toMatchObject({ ok: false, code: 'precondition_failed' });
  });

  it('rejects unknown hops', () => {
    expect(
      checkRegistrationTransition({
        from: 'rejected',
        to: 'approved',
        actor: 'super_admin',
        checkInStatus: 'not_checked_in',
      }),
    ).toMatchObject({ ok: false, code: 'invalid_transition' });
  });

  it('maps website statuses explicitly', () => {
    expect(mapSourceStatus('Registered')).toBe('submitted');
    expect(mapSourceStatus('Under Review')).toBe('under_review');
    expect(mapSourceStatus('APPROVED')).toBe('approved');
    expect(mapSourceStatus('Waitlisted')).toBe('waitlisted');
    expect(mapSourceStatus('something odd')).toBe('submitted');
    expect(mapSourceStatus(undefined)).toBe('submitted');
  });
});

describe('check-in state machine', () => {
  it('checks in approved registrations only', () => {
    expect(
      evaluateCheckIn({ registrationStatus: 'approved', checkInStatus: 'not_checked_in', actorRole: 'desk' }),
    ).toEqual({
      ok: true,
      kind: 'create',
    });
    expect(
      evaluateCheckIn({ registrationStatus: 'submitted', checkInStatus: 'not_checked_in', actorRole: 'desk' }),
    ).toMatchObject({ ok: false, code: 'not_eligible' });
  });

  it('treats a second scan as a duplicate, not a new check-in', () => {
    expect(evaluateCheckIn({ registrationStatus: 'approved', checkInStatus: 'checked_in', actorRole: 'desk' })).toEqual(
      {
        ok: true,
        kind: 'duplicate',
      },
    );
  });

  it('allows re-check-in after a reversal', () => {
    expect(evaluateCheckIn({ registrationStatus: 'approved', checkInStatus: 'reversed', actorRole: 'desk' })).toEqual({
      ok: true,
      kind: 'create',
    });
  });

  it('only lets desk and admin check in', () => {
    expect(
      evaluateCheckIn({ registrationStatus: 'approved', checkInStatus: 'not_checked_in', actorRole: 'volunteer' }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('lets only Super Admin reverse, with a reason', () => {
    expect(evaluateReverseCheckIn({ checkInStatus: 'checked_in', actorRole: 'desk', reason: 'oops' })).toMatchObject({
      code: 'forbidden',
    });
    expect(evaluateReverseCheckIn({ checkInStatus: 'checked_in', actorRole: 'super_admin', reason: '' })).toMatchObject(
      {
        code: 'reason_required',
      },
    );
    expect(
      evaluateReverseCheckIn({ checkInStatus: 'not_checked_in', actorRole: 'super_admin', reason: 'wrong person' }),
    ).toMatchObject({ code: 'invalid_transition' });
    expect(
      evaluateReverseCheckIn({ checkInStatus: 'checked_in', actorRole: 'super_admin', reason: 'wrong person' }),
    ).toEqual({
      ok: true,
    });
  });
});
