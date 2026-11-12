/**
 * Phase 3 database pieces against the real migrations (PGlite): helpdesk_api.whoami, the batched
 * writes, activation functions, golden questions, the release trigger, and the contract from the
 * backend pack builder to the Help Desk loader and engine.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { saveFaq, saveHelpdeskItem, updateEventInfo } from '../src/content/helpdeskContent';
import { setHelpdeskPackConfig } from '../src/core/helpdeskPackConfig';
import { handle } from '../src/helpdesk/engine/pipeline';
import { runGolden, SECURITY_GOLDEN } from '../src/helpdesk/ops/golden';
import { validatePack } from '../src/helpdesk/pack/validate';
import { activateReady } from '../src/helpdesk/ops/activate';
import type { ActivateOutcome, OpsPorts, Release } from '../src/helpdesk/types';
import { body, engine, EVENT_ID, SECRET, signedPack } from './helpdesk/fixtures';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { call, createUser, TEST_EVENT as EVENT, uid, type TestUser } from './helpers';

const asRole = <T>(role: string, text: string, params: unknown[] = []) =>
  testPg().transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true)`, [role]);
    return (await tx.query<T>(text, params)).rows;
  });

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };
const suspended: TestUser = { uid: uid('visitor-2'), role: 'visitor', status: 'suspended' };

beforeEach(async () => {
  await testPg()
    .exec(`truncate helpdesk.pack_releases, helpdesk.active_packs, helpdesk.failures, helpdesk.stage_counters,
    helpdesk.answer_counts, helpdesk.feedback_counts, helpdesk.unmatched_counts, helpdesk.golden_questions,
    helpdesk.pack_version_counters restart identity cascade`);
  for (const u of [admin, visitor, lead, suspended]) await createUser(u);
});
afterEach(() => setHelpdeskPackConfig(null));

describe('helpdesk_api.whoami (backend contract)', () => {
  const whoami = (user: TestUser | null, eventId: string = EVENT.id) =>
    asClient(testPg(), user?.uid ?? null, (sql) =>
      sql.query<{ r: { status: string; audience: string } }>(`select helpdesk_api.whoami($1) as r`, [eventId]),
    ).then((r) => r[0]!.r);

  it('returns the live audience of the token user', async () => {
    expect(await whoami(visitor)).toEqual({ status: 'ok', audience: 'attendee' });
    expect(await whoami(lead)).toEqual({ status: 'ok', audience: 'staff' });
    expect(await whoami(suspended)).toEqual({ status: 'not_permitted', audience: 'public' });
    expect(await whoami(visitor, 'other-event')).toMatchObject({ status: 'not_permitted' });
    await expect(whoami(null)).rejects.toThrow(/permission denied/);
  });
});

describe('batched writes (HD-19)', () => {
  it('counters add up across flushes; feedback accepts only fixed reasons', async () => {
    const batch = {
      stage: [
        {
          eventId: 'e',
          minute: '2026-12-18T10:00:00Z',
          stage: 'S6',
          code: 'PASS',
          channel: 'app',
          level: 'L1',
          count: 3,
          p95Ms: 40,
        },
      ],
      answers: [
        {
          eventId: 'e',
          answerId: 'a',
          level: 'L1',
          channel: 'app',
          language: 'en',
          hour: '2026-12-18T10:00:00Z',
          count: 2,
        },
      ],
      unmatched: [],
      feedback: [
        { eventId: 'e', answerId: 'a', reason: 'wrong', hour: '2026-12-18T10:00:00Z', count: 1 },
        { eventId: 'e', answerId: 'a', reason: 'free text', hour: '2026-12-18T10:00:00Z', count: 1 },
      ],
    };
    await asRole('helpdesk_service', `select helpdesk.add_counters($1::jsonb)`, [JSON.stringify(batch)]);
    batch.stage[0]!.p95Ms = 90;
    await asRole('helpdesk_service', `select helpdesk.add_counters($1::jsonb)`, [JSON.stringify(batch)]);
    const s = await testPg().query<{ count: number; p95_ms: number }>(
      `select count, p95_ms from helpdesk.stage_counters`,
    );
    expect(s.rows).toEqual([{ count: 6, p95_ms: 90 }]);
    expect((await testPg().query(`select count from helpdesk.answer_counts`)).rows).toEqual([{ count: 4 }]);
    expect((await testPg().query(`select reason, count from helpdesk.feedback_counts`)).rows).toEqual([
      { reason: 'wrong', count: 2 },
    ]);
  });

  it('failure rows and the scan’s counts', async () => {
    await asRole('helpdesk_service', `select helpdesk.record_failures($1::jsonb)`, [
      JSON.stringify([
        { traceId: 't1', eventId: 'e', channel: 'app', stage: 'S8', code: 'LOOKUP_ERROR', packVersion: 1 },
        { traceId: 't2', eventId: 'e', channel: 'app', stage: 'S8', code: 'LOOKUP_ERROR', packVersion: 1 },
      ]),
    ]);
    const r = await asRole<{ c: Record<string, number> }>('helpdesk_service', `select helpdesk.failure_counts(5) as c`);
    expect(r[0]!.c).toEqual({ LOOKUP_ERROR: 2 });
  });

  it('only the Help Desk role (and service role) can call them', async () => {
    for (const role of ['anon', 'authenticated']) {
      await expect(asRole(role, `select helpdesk.record_failures('[]'::jsonb)`)).rejects.toThrow(/permission denied/);
      await expect(asRole(role, `select helpdesk.activate_release('e', 1)`)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('activation functions and the release trigger', () => {
  const insert = (v: number) =>
    testPg().query(
      `insert into helpdesk.pack_releases (event_id, pack_version, path, content_hash, size_bytes) values ('e', $1, $2, 'h', 1)`,
      [v, `e/v${v}.json`],
    );

  it('a new ready release does not fail when activation cannot be requested (no Vault here)', async () => {
    await insert(1);
    expect((await testPg().query(`select status from helpdesk.pack_releases`)).rows).toEqual([{ status: 'ready' }]);
  });

  it('activate, supersede and reject keep exactly one active version', async () => {
    await insert(1);
    await insert(2);
    await insert(3);
    await asRole('helpdesk_service', `select helpdesk.activate_release('e', 1)`);
    await asRole('helpdesk_service', `select helpdesk.activate_release('e', 3)`);
    await asRole('helpdesk_service', `select helpdesk.supersede_release('e', 2)`);
    await insert(4);
    await asRole('helpdesk_service', `select helpdesk.reject_release('e', 4, 'PACK_HMAC_INVALID', 'P1: x')`);
    const rows = await testPg().query(
      `select pack_version, status, error_code from helpdesk.pack_releases order by pack_version`,
    );
    expect(rows.rows).toEqual([
      { pack_version: 1, status: 'superseded', error_code: null },
      { pack_version: 2, status: 'superseded', error_code: null },
      { pack_version: 3, status: 'active', error_code: null },
      { pack_version: 4, status: 'rejected', error_code: 'PACK_HMAC_INVALID' },
    ]);
    expect((await testPg().query(`select pack_version from helpdesk.active_packs`)).rows).toEqual([
      { pack_version: 3 },
    ]);
  });

  it('golden questions: the Help Desk role reads them, clients cannot', async () => {
    await testPg().query(
      `insert into helpdesk.golden_questions (id, event_id, question, channel, audience, expect, answer_id) values ('g1', 'e', 'Where?', 'app', 'public', 'answer', 'faq_venue')`,
    );
    expect(await asRole('helpdesk_service', `select id from helpdesk.golden_questions`)).toEqual([{ id: 'g1' }]);
    await expect(asRole('helpdesk_service', `delete from helpdesk.golden_questions`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(asRole('authenticated', `select 1 from helpdesk.golden_questions`)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('contract: backend pack builder to Help Desk loader and engine (HDP-06 section 10)', () => {
  it('a pack built from published content loads, passes the security set and answers', async () => {
    const files = new Map<string, string>();
    setHelpdeskPackConfig({
      store: { put: async (p, b) => void files.set(p, b) },
      secret: 'shared-secret',
      production: false,
    });
    await call(updateEventInfo, admin, {
      summary: 'The event summary.',
      helpdeskContacts: [{ label: 'Help desk', phone: '+91 90000 11111' }],
      safetyRoute: 'Find the nearest volunteer.',
      emergencyGuidance: 'Call 112.',
    });
    await call(saveFaq, admin, {
      id: 'venue',
      faq: { question: 'Where is the event held?', answer: 'At GIET University.', order: 1, published: true },
    });
    await call(saveHelpdeskItem, admin, {
      id: 'reg',
      item: {
        kind: 'answer',
        intent: 'registration.status',
        text: 'Your registration is {status}.',
        audience: ['attendee'],
        requiresLookup: 'registration.status',
        questionVariants: ['what is my registration status'],
        published: true,
      },
    });
    const raw = [...files.values()].pop()!;

    const check = await validatePack(raw, { secret: 'shared-secret', eventId: EVENT.id, rules: true });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect((await validatePack(raw, { secret: 'wrong-secret', eventId: EVENT.id })).ok).toBe(false);

    expect((await runGolden(check.pack, SECURITY_GOLDEN)).failed).toEqual([]);
    const e = engine(check.pack);
    const r = await handle(
      {
        traceId: 'contract-1',
        channel: 'website',
        eventId: EVENT.id,
        token: null,
        action: { type: 'ask', text: 'where is the event held' },
        misses: 0,
      },
      e.deps,
    );
    expect(r).toMatchObject({ outcome: 'answer', answerId: 'faq_venue', text: 'At GIET University.' });
    const personal = await handle(
      {
        traceId: 'contract-2',
        channel: 'website',
        eventId: EVENT.id,
        token: null,
        action: { type: 'ask', text: 'what is my registration status' },
        misses: 0,
      },
      e.deps,
    );
    expect(personal.outcome).toBe('sign_in');
  });
});

describe('activation is concurrency-safe and monotonic (phase 3 review, item 4)', () => {
  const svc = <T>(text: string, params: unknown[] = []) => asRole<T>('helpdesk_service', text, params);

  /** Publish a signed release and its copy, as the builder does. */
  const publish = async (v: number, raw?: string) => {
    await testPg().query(
      `insert into helpdesk.pack_releases (event_id, pack_version, path, content_hash, size_bytes) values ($1, $2, $3, 'h', 1)`,
      [EVENT_ID, v, `${EVENT_ID}/v${v}.json`],
    );
    await testPg().query(`insert into helpdesk.pack_files (event_id, pack_version, body) values ($1, $2, $3)`, [
      EVENT_ID,
      v,
      raw ?? (await signedPack(body(), v)),
    ]);
  };
  const state = async () =>
    (
      await testPg().query<{ pack_version: number; status: string }>(
        `select pack_version, status from helpdesk.pack_releases where event_id = $1 order by pack_version`,
        [EVENT_ID],
      )
    ).rows.map((r) => `${r.pack_version}:${r.status}`);
  const active = async () =>
    (
      await testPg().query<{ v: number }>(`select pack_version as v from helpdesk.active_packs where event_id = $1`, [
        EVENT_ID,
      ])
    ).rows[0]?.v ?? null;

  /** OpsPorts over the real SQL functions, as helpdesk_service; `gate` pauses one run before it validates. */
  const ports = (gate?: Promise<void>): OpsPorts => {
    const unused = async (): Promise<never> => {
      throw new Error('not used');
    };
    return {
      activeMode: async () => 'normal' as const,
      releases: async (eventId, status) =>
        (
          await svc<{
            event_id: string;
            pack_version: number;
            path: string;
            status: Release['status'];
            built_at: Date;
          }>(
            `select event_id, pack_version, path, status, built_at from helpdesk.pack_releases
             where status = $1 and ($2::text is null or event_id = $2) order by pack_version desc`,
            [status, eventId],
          )
        ).map((r) => ({
          eventId: r.event_id,
          packVersion: r.pack_version,
          path: r.path,
          status: r.status,
          builtAt: new Date(r.built_at).toISOString(),
        })),
      activeRelease: async (eventId) => {
        const r = await svc<{ v: number }>(`select pack_version as v from helpdesk.active_packs where event_id = $1`, [
          eventId,
        ]);
        return r[0] ? { packVersion: r[0].v, path: `${eventId}/v${r[0].v}.json` } : null;
      },
      readPack: async (path) => {
        if (gate) await gate;
        const v = Number(/v(\d+)\.json$/.exec(path)![1]);
        const r = await svc<{ body: string }>(
          `select body from helpdesk.pack_files where event_id = $1 and pack_version = $2`,
          [EVENT_ID, v],
        );
        return r[0]!.body;
      },
      activate: async (eventId, v) =>
        (await svc<{ r: ActivateOutcome }>(`select helpdesk.activate_release($1, $2) as r`, [eventId, v]))[0]!.r,
      reject: async (eventId, v, code, detail) => {
        await svc(`select helpdesk.reject_release($1, $2, $3, $4)`, [eventId, v, code, detail]);
      },
      supersede: async (eventId, v) => {
        await svc(`select helpdesk.supersede_release($1, $2)`, [eventId, v]);
      },
      goldenQuestions: async () => [],
      recordFailures: async (rows) => {
        await svc(`select helpdesk.record_failures($1::jsonb)`, [JSON.stringify(rows)]);
      },
      activeEvents: unused,
      whoami: unused,
      lookup: unused,
      createHelpRequest: unused,
      addCounters: unused,
      saveScan: unused,
      failureCounts: unused,
      rateHit: unused,
      waStoreInbound: unused,
      waClaimInbound: unused,
      waClaimStale: unused,
      waFinishInbound: unused,
      waGetSession: unused,
      waPutSession: unused,
      waEnqueue: unused,
      waClaimOutbound: unused,
      waMarkOutbound: unused,
      waQueueStats: unused,
      currentEventId: unused,
      waSetOptOut: unused,
      waTakeoverOpen: unused,
      waTakeoverRequest: unused,
      waTakeoverAddIn: unused,
      waTakeoverStats: unused,
    };
  };
  const opts = { secret: SECRET, production: false };

  it('activate_release never moves the active version backwards', async () => {
    for (const v of [1, 2, 3]) await publish(v);
    expect(await svc(`select helpdesk.activate_release($1, 3) as r`, [EVENT_ID])).toEqual([{ r: 'activated' }]);
    expect(await svc(`select helpdesk.activate_release($1, 2) as r`, [EVENT_ID])).toEqual([{ r: 'not_newer' }]);
    expect(await svc(`select helpdesk.activate_release($1, 3) as r`, [EVENT_ID])).toEqual([{ r: 'already_active' }]);
    expect(await svc(`select helpdesk.activate_release($1, 9) as r`, [EVENT_ID])).toEqual([{ r: 'not_found' }]);
    expect(await active()).toBe(3);
    expect(await state()).toEqual(['1:superseded', '2:superseded', '3:active']);
  });

  it('a rejected release cannot be activated, and the last good pack stays active', async () => {
    await publish(1);
    await svc(`select helpdesk.activate_release($1, 1)`, [EVENT_ID]);
    await publish(2);
    await svc(`select helpdesk.reject_release($1, 2, 'PACK_GOLDEN_FAILED', 'P6')`, [EVENT_ID]);
    expect(await svc(`select helpdesk.activate_release($1, 2) as r`, [EVENT_ID])).toEqual([{ r: 'not_ready' }]);
    expect(await active()).toBe(1);
  });

  it('two overlapping runs: the run that picked an older release cannot replace the newer active one', async () => {
    await publish(1);
    expect((await activateReady(ports(), opts)).map((r) => r.result)).toEqual(['activated']);

    await publish(2);
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    // Run B sees only v2 as ready, then pauses before validating it.
    const runB = activateReady(ports(gate), opts);
    await new Promise((r) => setTimeout(r, 20));

    // Meanwhile v3 is published and run A activates it.
    await publish(3);
    expect(await activateReady(ports(), opts)).toEqual([{ eventId: EVENT_ID, packVersion: 3, result: 'activated' }]);

    // Run B resumes with its stale view and tries v2.
    open();
    expect(await runB).toEqual([{ eventId: EVENT_ID, packVersion: 2, result: 'superseded', code: 'not_newer' }]);
    expect(await active()).toBe(3);
    expect(await state()).toEqual(['1:superseded', '2:superseded', '3:active']);
  });

  it('two runs racing for the same newest release both report it active, and it is activated once', async () => {
    await publish(1);
    const [a, b] = await Promise.all([activateReady(ports(), opts), activateReady(ports(), opts)]);
    expect([...a, ...b].map((r) => r.result)).toEqual(['activated', 'activated']);
    expect(await state()).toEqual(['1:active']);
  });

  it('a run with nothing newer than the active pack sets older ready releases aside, without failure rows', async () => {
    await publish(1);
    await publish(2);
    await svc(`select helpdesk.activate_release($1, 2)`, [EVENT_ID]);
    // A slow builder's older release can still be "ready" after a newer one became active.
    await testPg().query(
      `update helpdesk.pack_releases set status = 'ready' where event_id = $1 and pack_version = 1`,
      [EVENT_ID],
    );
    expect(await activateReady(ports(), opts)).toEqual([{ eventId: EVENT_ID, packVersion: 1, result: 'superseded' }]);
    expect(await state()).toEqual(['1:superseded', '2:active']);
    expect((await testPg().query(`select 1 from helpdesk.failures`)).rows).toEqual([]);
  });

  it('a broken newer release is rejected and the last good pack stays active', async () => {
    await publish(1);
    await activateReady(ports(), opts);
    await publish(2, (await signedPack(body(), 2)).replace('At the main campus hall.', 'Tampered.'));
    expect((await activateReady(ports(), opts))[0]).toMatchObject({
      packVersion: 2,
      result: 'rejected',
      code: 'PACK_HMAC_INVALID',
    });
    expect(await active()).toBe(1);
    expect(await state()).toEqual(['1:active', '2:rejected']);
  });
});
