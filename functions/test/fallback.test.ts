/** R-15, HD-20, HDP-11 section 5: the pack builder writes the static fallback content with every release. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HelpdeskFallback } from '@isf/shared';
import { setHelpdeskPackConfig } from '../src/core/helpdeskPackConfig';
import { saveFaq, updateEventInfo } from '../src/content';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { call, createUser, TEST_EVENT, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const faq = (question: string, audience: string[]) => ({
  question,
  answer: `Answer to ${question}`,
  order: 1,
  published: true,
  audience,
});

const anonFallback = () =>
  asClient(testPg(), null, (sql) =>
    sql.query<{ body: HelpdeskFallback; pack_version: number }>(
      `select body, pack_version from public.helpdesk_fallback`,
    ),
  );

beforeEach(async () => {
  setHelpdeskPackConfig({ store: { put: async () => {} }, secret: 's', production: false });
  await createUser(admin);
});
afterEach(() => setHelpdeskPackConfig(null));

describe('static fallback content', () => {
  it('has the safety route, contacts and public answers only, readable without signing in', async () => {
    await call(updateEventInfo, admin, {
      summary: 'Summary',
      helpdeskContacts: [{ label: 'Help desk', phone: '+91 90000 11111' }],
      safetyRoute: 'Go to the nearest volunteer.',
      emergencyGuidance: 'Call 112.',
    });
    await call(saveFaq, admin, { id: 'public-q', faq: faq('Where is the venue?', ['public']) });
    await call(saveFaq, admin, { id: 'staff-q', faq: faq('Where is the staff room?', ['staff']) });
    const [row] = await anonFallback();
    expect(row!.body).toMatchObject({
      eventId: TEST_EVENT.id,
      eventName: TEST_EVENT.name,
      safetyRoute: 'Go to the nearest volunteer.',
      emergencyGuidance: 'Call 112.',
      contacts: [{ label: 'Help desk', phone: '+91 90000 11111' }],
    });
    expect(row!.body.answers.map((a) => a.question)).toEqual(['Where is the venue?']);
    expect(row!.body.answers[0]!.asOf).toEqual(expect.any(String));
    // One copy per event, always the newest release.
    expect(row!.pack_version).toBeGreaterThanOrEqual(3);
  });
});
