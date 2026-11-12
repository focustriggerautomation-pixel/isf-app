/**
 * R-08 (OS-19, HQ-05 answered 7 Nov 2026): startup/exhibitor, jury and speaker/mentor roles and
 * the content-approver capability. Role, row-level security and Help Desk audience tests.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createAssistanceRequest } from '../src/assignments';
import { saveFaq } from '../src/content';
import { createRegistration } from '../src/registrations';
import { setUserRole } from '../src/roles';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { call, createUser, expectError, opId, row, seedTeams, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const startup: TestUser = { uid: uid('visitor-1'), role: 'startup' };
const jury: TestUser = { uid: uid('visitor-2'), role: 'jury' };
const speaker: TestUser = { uid: uid('visitor-3'), role: 'speaker' };
const approver: TestUser = { uid: uid('lead-1'), role: 'lead', caps: ['approveHelpdeskContent'] };
const lead: TestUser = { uid: uid('lead-2'), role: 'lead' };

const faq = (audience: string[], published = true) => ({
  question: 'How does judging work?',
  answer: 'Each panel scores against the published criteria.',
  order: 1,
  published,
  audience,
});
const faqsSeenBy = (u: TestUser | null) =>
  asClient(testPg(), u?.uid ?? null, (sql) => sql.query<{ id: string }>(`select id from public.faqs order by id`)).then(
    (r) => r.map((x) => x.id),
  );
const audienceOf = (u: TestUser) =>
  asClient(testPg(), u.uid, (sql) => sql.query<{ a: string }>(`select app.helpdesk_audience() as a`)).then(
    (r) => r[0]!.a,
  );

beforeEach(async () => {
  await seedTeams();
  for (const u of [admin, startup, jury, speaker, approver, lead]) await createUser(u);
});

describe('new roles (R-08)', () => {
  it('Super Admin assigns them; they are participants, not staff', async () => {
    const someone: TestUser = { uid: uid('visitor-9'), role: 'visitor' };
    await createUser(someone);
    await call(setUserRole, admin, { uid: someone.uid, role: 'jury', caps: [], reason: 'Jury panel 2026' });
    expect(await row('profiles', { id: someone.uid })).toMatchObject({ role: 'jury' });
    expect(await row('staff_directory', { userId: someone.uid })).toMatchObject({ listed: false });
    await expectError(
      call(setUserRole, admin, { uid: someone.uid, role: 'jury', caps: ['approveHelpdeskContent'], reason: 'nope' }),
      'invalid-argument',
    );
  });

  it('each maps to its Help Desk audience (HDP-02)', async () => {
    expect(await audienceOf(startup)).toBe('attendee');
    expect(await audienceOf(jury)).toBe('jury');
    expect(await audienceOf(speaker)).toBe('speaker');
    expect(await audienceOf(lead)).toBe('staff');
  });

  it('startups register like visitors; jury and speakers do not', async () => {
    const input = {
      operationId: opId('reg'),
      fullName: 'Asha Rao',
      category: 'startup_founder',
      organisation: 'Acme',
      phone: '+919876543210',
    };
    const res = await call(createRegistration, startup, input);
    expect(res).toMatchObject({ status: 'submitted' });
    await expectError(call(createRegistration, jury, { ...input, operationId: opId('reg') }), 'permission-denied');
    await expectError(call(createRegistration, speaker, { ...input, operationId: opId('reg') }), 'permission-denied');
  });

  it('jury and speakers can ask for help, always as assistance to the helpdesk team', async () => {
    const { requestId } = await call(createAssistanceRequest, jury, {
      operationId: opId('help'),
      kind: 'staffing',
      description: 'Need a projector in room 2',
    });
    expect(await row('assistance_requests', { id: requestId })).toMatchObject({
      kind: 'assistance',
      teamId: 'registration',
    });
  });

  it('answers written for the jury reach only the jury (and Super Admin)', async () => {
    await call(saveFaq, admin, { id: 'judging', faq: faq(['jury']) });
    await call(saveFaq, admin, { id: 'open', faq: { ...faq(['public']), question: 'Where is the venue?' } });
    expect(await faqsSeenBy(jury)).toEqual(['judging', 'open']);
    expect(await faqsSeenBy(speaker)).toEqual(['open']);
    expect(await faqsSeenBy(startup)).toEqual(['open']);
    expect(await faqsSeenBy(null)).toEqual(['open']);
  });
});

describe('content approver capability (R-08)', () => {
  it('a staff member holding it publishes FAQs and sees drafts; others cannot', async () => {
    await call(saveFaq, approver, { id: 'draft-q', faq: faq(['public'], false) });
    expect(await row('faqs', { id: 'draft-q' })).toMatchObject({ status: 'draft' });
    expect(await faqsSeenBy(approver)).toEqual(['draft-q']);
    expect(await faqsSeenBy(lead)).toEqual([]);
    await expectError(call(saveFaq, lead, { id: 'x', faq: faq(['public']) }), 'permission-denied');
    await expectError(call(saveFaq, jury, { id: 'x', faq: faq(['public']) }), 'permission-denied');
  });

  it('only staff roles may hold it', async () => {
    await call(setUserRole, admin, {
      uid: lead.uid,
      role: 'faculty',
      caps: ['approveHelpdeskContent'],
      reason: 'Content approver for 2026',
    });
    expect(await row('profiles', { id: lead.uid })).toMatchObject({ caps: ['approveHelpdeskContent'] });
  });
});
