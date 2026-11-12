import type { SupabaseClient } from '@supabase/supabase-js';
import { FUNCTION_NAMES } from '@isf/shared';
import {
  callFunction,
  REALTIME_TABLES,
  refreshAfterChange,
  setSupabaseClientForTests,
  TIMED_REFRESH_MS,
  watchTable,
} from './supabase';

/** A fake realtime channel: tests fire change events and connection status by hand. */
function fakeClient() {
  const handlers: (() => void)[] = [];
  let status: ((s: string) => void) | null = null;
  const filters: unknown[] = [];
  const channel = {
    on(_type: string, filter: unknown, cb: () => void) {
      filters.push(filter);
      handlers.push(cb);
      return channel;
    },
    subscribe(cb: (s: string) => void) {
      status = cb;
      return channel;
    },
  };
  const removed: unknown[] = [];
  const client = {
    channel: () => channel,
    removeChannel: async (c: unknown) => removed.push(c),
    auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) },
  } as unknown as SupabaseClient;
  return {
    client,
    filters,
    removed,
    change: () => handlers.forEach((h) => h()),
    status: (s: string) => status?.(s),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => setSupabaseClientForTests(null));

describe('watchTable', () => {
  it('loads now, reloads on changes and on reconnect, and stops on unsubscribe', async () => {
    const fake = fakeClient();
    setSupabaseClientForTests(fake.client);
    let n = 0;
    const onNext = jest.fn();
    const stop = watchTable(
      [{ table: 'assistance_requests', filter: 'team_id=eq.food' }],
      async () => ++n,
      onNext,
      jest.fn(),
    );
    await flush();
    expect(onNext).toHaveBeenLastCalledWith({ data: 1, fromCache: false });
    expect(fake.filters).toEqual([
      { event: '*', schema: 'public', table: 'assistance_requests', filter: 'team_id=eq.food' },
    ]);

    fake.status('SUBSCRIBED'); // first subscription: already loaded
    await flush();
    expect(n).toBe(1);
    fake.change();
    await flush();
    expect(onNext).toHaveBeenLastCalledWith({ data: 2, fromCache: false });
    fake.status('SUBSCRIBED'); // reconnect: fetch what was missed
    await flush();
    expect(n).toBe(3);

    stop();
    expect(fake.removed).toHaveLength(1);
    fake.change();
    await flush();
    expect(onNext).toHaveBeenCalledTimes(3);
  });

  it('coalesces bursts of changes into one extra reload', async () => {
    const fake = fakeClient();
    setSupabaseClientForTests(fake.client);
    let n = 0;
    let release: () => void = () => {};
    const load = () => new Promise<number>((resolve) => (release = () => resolve(++n)));
    watchTable([{ table: 'inbox' }], load, jest.fn(), jest.fn());
    fake.change();
    fake.change();
    fake.change();
    release();
    await flush();
    release();
    await flush();
    expect(n).toBe(2);
  });

  it('uses a timed refresh, not Realtime, for tables outside the budget (R-09)', async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeClient();
      setSupabaseClientForTests(fake.client);
      let n = 0;
      const stop = watchTable([{ table: 'sessions' }, { table: 'events' }], async () => ++n, jest.fn(), jest.fn());
      await Promise.resolve();
      expect(fake.filters).toEqual([]); // no channel
      expect(n).toBe(1);
      jest.advanceTimersByTime(TIMED_REFRESH_MS);
      await Promise.resolve();
      expect(n).toBe(2);
      stop();
      jest.advanceTimersByTime(TIMED_REFRESH_MS * 3);
      await Promise.resolve();
      expect(n).toBe(2);
      expect(fake.removed).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps Realtime for desk scanning, assistance queues and the inbox', () => {
    for (const t of ['checkins', 'registrations', 'assistance_requests', 'inbox'])
      expect(REALTIME_TABLES.has(t)).toBe(true);
    for (const t of ['sessions', 'faqs', 'venues', 'announcements', 'tasks', 'events']) {
      expect(REALTIME_TABLES.has(t)).toBe(false);
    }
  });

  it('reports load failures', async () => {
    const fake = fakeClient();
    setSupabaseClientForTests(fake.client);
    const onError = jest.fn();
    watchTable([{ table: 'inbox' }], async () => Promise.reject(new Error('offline')), jest.fn(), onError);
    await flush();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'offline' }));
  });

  it('reloads screens that are not live as soon as the user changes something', async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeClient();
      setSupabaseClientForTests(fake.client);
      let teams = 0;
      let inbox = 0;
      const stopTeams = watchTable([{ table: 'teams' }], async () => ++teams, jest.fn(), jest.fn());
      const stopInbox = watchTable([{ table: 'inbox' }], async () => ++inbox, jest.fn(), jest.fn());
      await Promise.resolve();
      expect([teams, inbox]).toEqual([1, 1]);

      refreshAfterChange(); // long before the timed refresh
      await Promise.resolve();
      expect(teams).toBe(2);
      expect(inbox).toBe(1); // live tables reload from Realtime instead

      stopTeams();
      refreshAfterChange();
      await Promise.resolve();
      expect(teams).toBe(2); // an unmounted screen is not reloaded
      stopInbox();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('callFunction', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('refreshes non-live screens after a change, not after a read', async () => {
    const fake = fakeClient();
    setSupabaseClientForTests(fake.client);
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { ok: true } }),
    })) as never;
    let loads = 0;
    const stop = watchTable([{ table: 'teams' }], async () => ++loads, jest.fn(), jest.fn());
    await flush();
    expect(loads).toBe(1);

    await callFunction(FUNCTION_NAMES.getDashboardStats, {});
    await flush();
    expect(loads).toBe(1); // a read never triggers reloads (a screen may load through one)

    await callFunction(FUNCTION_NAMES.setTeamMembership, {});
    await flush();
    expect(loads).toBe(2);
    stop();
  });

  it('does not refresh when the change failed', async () => {
    const fake = fakeClient();
    setSupabaseClientForTests(fake.client);
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 'failed-precondition', message: 'Add a juror first.' } }),
    })) as never;
    let loads = 0;
    const stop = watchTable([{ table: 'jury_rounds' }], async () => ++loads, jest.fn(), jest.fn());
    await flush();
    await expect(callFunction(FUNCTION_NAMES.setJuryRoundStatus, {})).rejects.toMatchObject({
      message: 'Add a juror first.',
    });
    await flush();
    expect(loads).toBe(1);
    stop();
  });
});
