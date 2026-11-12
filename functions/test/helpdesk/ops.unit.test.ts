/** Counters, activation (P6, P7), golden runner and scan (HDP-21, HDP-22, FM-02, FM-07, FM-13). */
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../src/helpdesk/config';
import { activateReady } from '../../src/helpdesk/ops/activate';
import { Counters } from '../../src/helpdesk/ops/counters';
import { runGolden, SECURITY_GOLDEN } from '../../src/helpdesk/ops/golden';
import { formatScan, runScan } from '../../src/helpdesk/ops/scan';
import { answer, body, EVENT_ID, loaded, MemoryPorts, SECRET, signedPack } from './fixtures';

describe('Counters', () => {
  it('adds up counts per key and writes them in one batch when due', async () => {
    const ports = new MemoryPorts();
    let now = new Date('2026-12-18T10:00:05Z');
    const c = new Counters(
      ports,
      () => now,
      () => {},
    );
    c.count('e', 'S6', 'PASS', 'app', 'L1', 12);
    c.count('e', 'S6', 'PASS', 'app', 'L1', 40);
    c.count('e', 'S6', 'NO_MATCH', 'app', 'L5');
    expect(c.due()).toBe(false);
    now = new Date(now.getTime() + LIMITS.counterFlushMs);
    expect(c.due()).toBe(true);
    await c.flush();
    expect(ports.counterBatches[0]!.stage).toEqual([
      {
        eventId: 'e',
        minute: '2026-12-18T10:00:00.000Z',
        stage: 'S6',
        code: 'PASS',
        channel: 'app',
        level: 'L1',
        count: 2,
        p95Ms: 40,
      },
      {
        eventId: 'e',
        minute: '2026-12-18T10:00:00.000Z',
        stage: 'S6',
        code: 'NO_MATCH',
        channel: 'app',
        level: 'L5',
        count: 1,
        p95Ms: null,
      },
    ]);
  });

  it('keeps counts while the database is down and writes them later (FM-07)', async () => {
    const ports = new MemoryPorts();
    const logs: string[] = [];
    const c = new Counters(
      ports,
      () => new Date(),
      (m) => logs.push(m),
    );
    ports.failWrites = true;
    c.count('e', 'S1', 'PASS', 'app');
    c.fail({ traceId: 't', eventId: 'e', channel: 'app', stage: 'S8', code: 'LOOKUP_ERROR', packVersion: 1 });
    await c.flush();
    c.count('e', 'S1', 'PASS', 'app');
    await c.flush();
    expect(logs).toHaveLength(1); // logged once, not on every retry
    ports.failWrites = false;
    await c.flush();
    expect(ports.counterBatches[0]!.stage[0]!.count).toBe(2);
    expect(ports.failureRows.map((f) => f.code)).toEqual(['LOOKUP_ERROR']);
    expect(c.flushFailed).toBe(false);
  });

  it('samples one successful request in N', () => {
    const ports = new MemoryPorts();
    const c = new Counters(
      ports,
      () => new Date(),
      () => {},
    );
    for (let i = 0; i < LIMITS.sampleOkEvery * 2; i++)
      c.ok({ traceId: `t${i}`, eventId: 'e', channel: 'app', stage: 'S12', packVersion: 1 });
    void c.flush();
    return c.flush().then(() => expect(ports.failureRows.filter((f) => f.code === 'SAMPLE_OK')).toHaveLength(2));
  });
});

describe('golden runner', () => {
  it('HT-S03: the security set passes against a well-formed pack', async () => {
    const report = await runGolden(await loaded(), SECURITY_GOLDEN);
    expect(report.failed).toEqual([]);
    expect(report.total).toBe(SECURITY_GOLDEN.length);
  });

  it('reports which event questions fail and why', async () => {
    const report = await runGolden(await loaded(), [
      {
        id: 'g1',
        question: 'Where is the event held?',
        channel: 'website',
        audience: 'public',
        expect: 'answer',
        answerId: 'venue',
      },
      { id: 'g2', question: 'Is there parking?', channel: 'website', audience: 'public', expect: 'choose' },
      {
        id: 'g3',
        question: 'When is lunch?',
        channel: 'website',
        audience: 'public',
        expect: 'answer',
        answerId: 'venue',
      },
    ]);
    expect(report).toMatchObject({
      total: 3,
      passed: 2,
      failed: [{ id: 'g3', expected: 'answer:venue', got: 'answer:lunch' }],
    });
  });
});

describe('activateReady (P2 to P7)', () => {
  it('activates the newest ready release and supersedes older ready ones', async () => {
    const ports = new MemoryPorts();
    await ports.publish(await signedPack(body(), 1), 1);
    await ports.publish(await signedPack(body(), 2), 2);
    const out = await activateReady(ports, { secret: SECRET, production: false });
    expect(out).toEqual([{ eventId: EVENT_ID, packVersion: 2, result: 'activated' }]);
    expect(ports.releasesList.map((r) => `${r.packVersion}:${r.status}`)).toEqual(['1:superseded', '2:active']);
  });

  it('rejects a broken release and keeps the last good one active (FM-01)', async () => {
    const ports = new MemoryPorts();
    await ports.publish(await signedPack(body(), 1), 1);
    await activateReady(ports, { secret: SECRET, production: false });
    await ports.publish((await signedPack(body(), 2)).replace('At the main campus hall.', 'X'), 2);
    const out = await activateReady(ports, { secret: SECRET, production: false });
    expect(out[0]).toMatchObject({ result: 'rejected', code: 'PACK_HMAC_INVALID' });
    expect(ports.active.get(EVENT_ID)).toBe(1);
    expect(ports.failureRows.map((f) => `${f.stage}:${f.code}`)).toEqual(['P:PACK_HMAC_INVALID']);
  });

  it('P6: a pack that breaks a golden question is rejected; production needs a golden set', async () => {
    const ports = new MemoryPorts();
    ports.golden = [
      {
        id: 'g-venue',
        question: 'Where is the event held?',
        channel: 'website',
        audience: 'public',
        expect: 'answer',
        answerId: 'venue',
      },
    ];
    const without = body({ answers: [answer({ answerId: 'other', q: ['Something else?'], a: 'Other.' })] });
    await ports.publish(await signedPack(without, 1), 1);
    expect((await activateReady(ports, { secret: SECRET, production: false }))[0]).toMatchObject({
      result: 'rejected',
      code: 'PACK_GOLDEN_FAILED',
    });

    const prod = new MemoryPorts();
    await prod.publish(await signedPack(body(), 1), 1);
    expect((await activateReady(prod, { secret: SECRET, production: true }))[0]).toMatchObject({
      result: 'rejected',
      code: 'PACK_GOLDEN_FAILED',
      detail: 'P6: no golden questions for this event',
    });
  });

  it('a Storage outage leaves the release ready to retry, then reports it stale after 2 minutes (FM-02)', async () => {
    const ports = new MemoryPorts();
    await ports.publish(await signedPack(body(), 1), 1, EVENT_ID, new Date(Date.now() - 30_000).toISOString());
    ports.failStorage = true;
    expect((await activateReady(ports, { secret: SECRET, production: false }))[0]).toMatchObject({
      result: 'retry',
      code: 'STORAGE_UNREACHABLE',
    });
    ports.releasesList[0]!.builtAt = new Date(Date.now() - 5 * 60_000).toISOString();
    expect((await activateReady(ports, { secret: SECRET, production: false }))[0]).toMatchObject({
      result: 'stale',
      code: 'PACK_STALE',
    });
    expect(ports.releasesList[0]!.status).toBe('ready');
  });
});

describe('scan (HDP-21 section 5)', () => {
  it('checks every area for real and saves the result', async () => {
    const ports = new MemoryPorts();
    await ports.publish(await signedPack(body(), 1), 1);
    await activateReady(ports, { secret: SECRET, production: false });
    const report = await runScan(ports, { secret: SECRET, production: false, syntheticUserToken: 'token-attendee' });
    const by = Object.fromEntries(report.lines.map((l) => [l.area, l.status]));
    expect(by).toMatchObject({
      DB: 'PASS',
      LIMITS: 'PASS',
      RELEASE: 'PASS',
      STORAGE: 'PASS',
      FILE: 'PASS',
      SAFETY: 'PASS',
      LOOKUP: 'PASS',
      GOLDEN: 'PASS',
      API: 'SKIP',
      WHATSAPP: 'SKIP',
      AI: 'SKIP',
    });
    expect(report.overall).toBe('PASS');
    expect(ports.scans).toHaveLength(1);
    expect(formatScan(report)).toMatch(/RESULT {3}all areas pass/);
  });

  it('names the failing area and its owner', async () => {
    const ports = new MemoryPorts();
    const b = body();
    b.contacts.safetyRoute = {};
    await ports.publish(await signedPack(b, 1), 1);
    await activateReady(ports, { secret: SECRET, production: false });
    ports.failureRows.push({
      traceId: 't',
      eventId: EVENT_ID,
      channel: 'app',
      stage: 'PL',
      code: 'DB_UNREACHABLE',
      packVersion: 1,
    });
    const report = await runScan(ports, { secret: SECRET, production: false, syntheticUserToken: null });
    expect(report.failingAreas.sort()).toEqual(['LIMITS', 'SAFETY']);
    expect(report.lines.find((l) => l.area === 'SAFETY')).toMatchObject({
      status: 'FAIL',
      owner: 'Content owner (critical)',
    });
    expect(report.lines.find((l) => l.area === 'LOOKUP')?.status).toBe('SKIP');
  });

  it('a database that cannot be reached is reported, not hidden', async () => {
    const ports = new MemoryPorts();
    ports.activeEvents = async () => Promise.reject(new Error('db down'));
    ports.failWrites = true;
    const report = await runScan(ports, { secret: SECRET, production: false, syntheticUserToken: null });
    expect(report.overall).toBe('FAIL');
    expect(report.failingAreas).toContain('DB');
  });
});
