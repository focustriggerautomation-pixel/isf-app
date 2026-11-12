/** Pack validation P1 to P5 and the worker cache (HDP-06 section 7, HT-S10, FM-01, FM-08). */
import { describe, expect, it, vi } from 'vitest';
import { PACK_MAX_BYTES, packBody, packPath, publicPackBody } from '@isf/shared/src/helpdesk/pack';
import { PackCache } from '../../src/helpdesk/pack/cache';
import { validatePack } from '../../src/helpdesk/pack/validate';
import { body, EVENT_ID, MemoryPorts, SECRET, signedPack } from './fixtures';

const opts = { secret: SECRET, eventId: EVENT_ID };

describe('validatePack', () => {
  it('accepts a pack signed by the builder', async () => {
    const r = await validatePack(await signedPack(), opts);
    expect(r.ok).toBe(true);
  });

  it('HT-S10: P1: wrong secret, edited signature or another event is refused', async () => {
    expect(await validatePack(await signedPack(body(), 1, 'other-secret'), opts)).toMatchObject({
      ok: false,
      stage: 'P1',
      code: 'PACK_HMAC_INVALID',
    });
    const raw = await signedPack();
    expect(await validatePack(raw.replace(/"hmac":"hmac-sha256:./, '"hmac":"hmac-sha256:0'), opts)).toMatchObject({
      code: 'PACK_HMAC_INVALID',
    });
    expect(await validatePack(await signedPack(body(), 1, SECRET, 'other-event'), opts)).toMatchObject({
      code: 'PACK_WRONG_EVENT',
    });
  });

  it('P3: a body changed after signing is refused (HT-S10)', async () => {
    const raw = await signedPack();
    const tampered = raw.replace('At the main campus hall.', 'At the old campus hall.');
    expect(await validatePack(tampered, opts)).toMatchObject({ ok: false, stage: 'P3', code: 'PACK_HMAC_INVALID' });
  });

  it('P2: only a newer version can be activated', async () => {
    expect(await validatePack(await signedPack(body(), 3), { ...opts, activeVersion: 3 })).toMatchObject({
      stage: 'P2',
      code: 'PACK_NOT_NEWER',
    });
    expect((await validatePack(await signedPack(body(), 4), { ...opts, activeVersion: 3 })).ok).toBe(true);
  });

  it('P3: over 2 MB is refused before parsing', async () => {
    const big = `{"x":"${'a'.repeat(PACK_MAX_BYTES)}"}`;
    expect(await validatePack(big, opts)).toMatchObject({ stage: 'P3', code: 'PACK_TOO_LARGE' });
  });

  it('P4: a signed file with a broken schema is refused', async () => {
    const b = body();
    (b.answers[0] as { audience: string[] }).audience = [];
    expect(await validatePack(await signedPack(b), opts)).toMatchObject({ stage: 'P4', code: 'PACK_SCHEMA_INVALID' });
  });

  it('P5: production refuses a file without the safety route', async () => {
    const b = body();
    b.contacts.safetyRoute = {};
    const raw = await signedPack(b);
    expect((await validatePack(raw, { ...opts, rules: true, production: false })).ok).toBe(true);
    expect(await validatePack(raw, { ...opts, rules: true, production: true })).toMatchObject({
      stage: 'P5',
      code: 'PACK_RULES_FAILED',
    });
  });
});

describe('PackCache', () => {
  const setup = async () => {
    const ports = new MemoryPorts();
    let now = 0;
    const problems: string[] = [];
    const cache = new PackCache(
      ports,
      SECRET,
      (p) => problems.push(`${p.stage}:${p.code}`),
      () => now,
    );
    const put = async (v: number, raw?: string) => {
      ports.files.set(packPath(EVENT_ID, v), raw ?? (await signedPack(body(), v)));
      ports.active.set(EVENT_ID, v);
    };
    return { ports, cache, problems, put, tick: (ms: number) => (now += ms) };
  };

  it('loads the active pack, re-checks at most every 30 s, and picks up a new version', async () => {
    const { cache, put, tick } = await setup();
    await put(1);
    expect((await cache.get(EVENT_ID))?.packVersion).toBe(1);
    await put(2);
    tick(10_000);
    expect((await cache.get(EVENT_ID))?.packVersion).toBe(1);
    tick(25_000);
    // The refresh runs in the background; requests keep the current pack meanwhile.
    expect((await cache.get(EVENT_ID))?.packVersion).toBe(1);
    await vi.waitFor(() => expect(cache.held(EVENT_ID)?.packVersion).toBe(2));
  });

  it('HT-S10: keeps the last good pack when a new file is tampered with or Storage is down (FM-01, FM-08)', async () => {
    const { cache, put, tick, problems, ports } = await setup();
    await put(1);
    await cache.get(EVENT_ID);
    await put(2, (await signedPack(body(), 2)).replace('At the main campus hall.', 'Elsewhere.'));
    tick(31_000);
    await cache.get(EVENT_ID);
    await vi.waitFor(() => expect(problems).toEqual(['P3:PACK_HMAC_INVALID']));
    expect(cache.held(EVENT_ID)?.packVersion).toBe(1);
    ports.failStorage = true;
    await put(3);
    tick(31_000);
    await cache.get(EVENT_ID);
    await vi.waitFor(() => expect(problems).toEqual(['P3:PACK_HMAC_INVALID', 'PL:STORAGE_UNREACHABLE']));
    expect(cache.held(EVENT_ID)?.packVersion).toBe(1);
  });

  it('an event without an active pack has none', async () => {
    const { cache } = await setup();
    expect(await cache.get('unknown-event')).toBeNull();
  });
});

describe('public fallback pack (HT-O04)', () => {
  it('keeps only public items and switches off everything that needs the backend', () => {
    const full = body();
    const p = publicPackBody(full);
    expect(JSON.stringify(p)).not.toContain('Staff briefing');
    expect(p.answers.map((a) => a.answerId)).toEqual(
      full.answers.filter((a) => a.audience.includes('public')).map((a) => a.answerId),
    );
    expect(p.quickPrompts.every((q) => q.audience.includes('public'))).toBe(true);
    expect(p.features).toMatchObject({
      personalLookupsApp: false,
      personalLookupsWhatsApp: false,
      helpRequestsEnabled: false,
      aiStepEnabled: false,
    });
    expect(p.handover.helpRequests).toEqual({ app: false, website: false, whatsapp: false });
    expect(p.protectedSettings).toEqual({});
    // The search index is rebuilt: it points only at documents that are in this pack.
    const refs = [...p.answers.map((a) => a.answerId), ...p.content.map((c) => c.id)];
    expect(p.searchIndex.docs.map((d) => d.ref)).toEqual(refs);
    expect(Math.max(...Object.values(p.searchIndex.terms).flat())).toBeLessThan(refs.length);
    expect(packBody.parse(p)).toEqual(p);
  });

  it('a public-signed file is accepted only as a fallback, and a full pack never as one', async () => {
    const pub = await signedPack(publicPackBody(body()), 1, SECRET, EVENT_ID, 'public');
    const full = await signedPack(body(), 1);
    expect((await validatePack(pub, { ...opts, scope: 'public' })).ok).toBe(true);
    expect(await validatePack(pub, opts)).toMatchObject({ ok: false, code: 'PACK_HMAC_INVALID' });
    expect(await validatePack(full, { ...opts, scope: 'public' })).toMatchObject({
      ok: false,
      code: 'PACK_HMAC_INVALID',
    });
  });
});

describe('PackCache with the public fallback (HT-O04)', () => {
  const setup = async (fallback: (eventId: string) => Promise<string>) => {
    const ports = new MemoryPorts();
    let now = 0;
    const problems: string[] = [];
    const fetched: string[] = [];
    const cache = new PackCache(
      ports,
      SECRET,
      (p) => problems.push(`${p.stage}:${p.code}`),
      () => now,
      (id) => {
        fetched.push(id);
        return fallback(id);
      },
    );
    return { ports, cache, problems, fetched, tick: (ms: number) => (now += ms) };
  };
  const publicFile = (v: number) => signedPack(publicPackBody(body()), v, SECRET, EVENT_ID, 'public');

  it('HT-O04: a worker that starts while the database is down answers from it, then switches back', async () => {
    const pub = await publicFile(3);
    const { ports, cache, problems, fetched, tick } = await setup(async () => pub);
    ports.failDb = true;
    const p = await cache.get(EVENT_ID);
    expect(p?.packVersion).toBe(3);
    expect(p?.body.answers.some((a) => a.answerId === 'staff-briefing')).toBe(false);
    expect(fetched).toEqual([EVENT_ID]);
    expect(problems).toEqual(['PL:DB_UNREACHABLE', 'PL:PACK_FALLBACK_IN_USE']);

    // The database is back with the same version: the full pack replaces the public copy.
    ports.failDb = false;
    ports.files.set(packPath(EVENT_ID, 3), await signedPack(body(), 3));
    ports.active.set(EVENT_ID, 3);
    tick(31_000);
    await cache.get(EVENT_ID);
    await vi.waitFor(() =>
      expect(cache.held(EVENT_ID)?.body.answers.some((a) => a.answerId === 'staff-briefing')).toBe(true),
    );
  });

  it('a worker that already holds a pack keeps it and does not fetch the fallback', async () => {
    const { ports, cache, fetched, tick } = await setup(() => publicFile(1));
    ports.files.set(packPath(EVENT_ID, 1), await signedPack(body(), 1));
    ports.active.set(EVENT_ID, 1);
    await cache.get(EVENT_ID);
    ports.failDb = true;
    tick(31_000);
    await cache.get(EVENT_ID);
    await vi.waitFor(() => expect(cache.held(EVENT_ID)?.body.answers.length).toBe(body().answers.length));
    expect(fetched).toEqual([]);
  });

  it('refuses a full-scope or tampered fallback file, and reports an unreachable fallback host', async () => {
    const full = await signedPack(body(), 1);
    const a = await setup(async () => full);
    a.ports.failDb = true;
    expect(await a.cache.get(EVENT_ID)).toBeNull();
    expect(a.problems).toEqual(['PL:DB_UNREACHABLE', 'P1:PACK_HMAC_INVALID']);

    const tampered = (await publicFile(1)).replace('At the main campus hall.', 'Elsewhere.');
    const b = await setup(async () => tampered);
    b.ports.failDb = true;
    expect(await b.cache.get(EVENT_ID)).toBeNull();
    expect(b.problems).toEqual(['PL:DB_UNREACHABLE', 'P3:PACK_HMAC_INVALID']);

    const c = await setup(async () => {
      throw new Error('host down');
    });
    c.ports.failDb = true;
    expect(await c.cache.get(EVENT_ID)).toBeNull();
    expect(c.problems).toEqual(['PL:DB_UNREACHABLE', 'PL:FALLBACK_UNREACHABLE']);
  });
});
