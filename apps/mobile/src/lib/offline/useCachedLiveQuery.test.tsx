import { act, renderHook } from '@testing-library/react-native';
import { cacheKey, writeCache } from './cache';
import { useCachedLiveQuery, type LiveResult } from './useCachedLiveQuery';

type Listener = { next: (r: LiveResult<string[]>) => void; error: (e: unknown) => void };

function fakeSource() {
  const listeners: Listener[] = [];
  const subscribe = (next: Listener['next'], error: Listener['error']) => {
    listeners.push({ next, error });
    return () => {};
  };
  return {
    subscribe,
    emit: (r: LiveResult<string[]>) => listeners.forEach((l) => l.next(r)),
    fail: (e: unknown) => listeners.forEach((l) => l.error(e)),
  };
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

describe('useCachedLiveQuery', () => {
  const key = cacheKey('public', 'test');

  it('shows cached data as stale until the server confirms (§12.1)', async () => {
    await writeCache(key, ['cached session'], Date.parse('2026-12-18T03:00:00Z'));
    const src = fakeSource();
    const { result } = await renderHook(() => useCachedLiveQuery({ cacheKey: key, subscribe: src.subscribe }));
    await flush();
    expect(result.current.data).toEqual(['cached session']);
    expect(result.current.isStale).toBe(true);

    await act(async () => src.emit({ data: ['fresh session'], fromCache: false }));
    expect(result.current.data).toEqual(['fresh session']);
    expect(result.current.isStale).toBe(false);
  });

  it('never replaces cached data with an unconfirmed offline snapshot', async () => {
    await writeCache(key, ['cached session'], 1);
    const src = fakeSource();
    const { result } = await renderHook(() => useCachedLiveQuery({ cacheKey: key, subscribe: src.subscribe }));
    await flush();
    await act(async () => src.emit({ data: [], fromCache: true }));
    expect(result.current.data).toEqual(['cached session']);
    expect(result.current.isStale).toBe(true);
  });

  it('keeps cached data with an error message when the server fails', async () => {
    await writeCache(key, ['cached session'], 1);
    const src = fakeSource();
    const { result } = await renderHook(() => useCachedLiveQuery({ cacheKey: key, subscribe: src.subscribe }));
    await flush();
    await act(async () => src.fail(Object.assign(new Error('offline'), { code: 'unavailable' })));
    expect(result.current.status).toBe('ready');
    expect(result.current.data).toEqual(['cached session']);
    expect(result.current.error).toBe('You appear to be offline.');
  });

  it('reports an error state when there is nothing cached', async () => {
    const src = fakeSource();
    const { result } = await renderHook(() =>
      useCachedLiveQuery({ cacheKey: cacheKey('public', 'empty'), subscribe: src.subscribe }),
    );
    await flush();
    await act(async () => src.fail(Object.assign(new Error('permission denied for table tasks'), { code: '42501' })));
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('You do not have permission to view this.');
  });

  it('caches confirmed server data for the next offline start', async () => {
    const k = cacheKey('public', 'persist');
    const src = fakeSource();
    await renderHook(() => useCachedLiveQuery({ cacheKey: k, subscribe: src.subscribe }));
    await act(async () => src.emit({ data: ['a', 'b'], fromCache: false }));
    const src2 = fakeSource();
    const { result } = await renderHook(() => useCachedLiveQuery({ cacheKey: k, subscribe: src2.subscribe }));
    await flush();
    expect(result.current.data).toEqual(['a', 'b']);
    expect(result.current.isStale).toBe(true);
  });
});
