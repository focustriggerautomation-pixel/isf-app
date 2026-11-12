import { useCallback, useEffect, useRef, useState } from 'react';
import { toUserMessage } from '../errors';
import type { Resource } from '../resource';
import { readCache, writeCache } from './cache';

export type Unsubscribe = () => void;

/** A live result from a repository. `fromCache` = not confirmed by the server. */
export interface LiveResult<T> {
  data: T;
  fromCache: boolean;
}

export type Subscribe<T> = (onNext: (result: LiveResult<T>) => void, onError: (error: unknown) => void) => Unsubscribe;

interface CachedLiveQueryOptions<T> {
  /** Offline cache key; omit for data that must not be cached. */
  cacheKey?: string | null;
  subscribe: Subscribe<T> | null;
  /** Dependencies that should restart the subscription. */
  deps?: readonly unknown[];
}

/**
 * Subscribes to authoritative data, falling back to the offline cache. Cached
 * data is always flagged stale until the server confirms it; a server-less
 * snapshot never overwrites newer cached data (§12.1, §12.3).
 */
export function useCachedLiveQuery<T>({ cacheKey, subscribe, deps = [] }: CachedLiveQueryOptions<T>): Resource<T> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<Resource<T>, 'refresh'>>({
    status: 'loading',
    data: undefined,
    error: null,
    isStale: false,
    lastUpdated: null,
  });
  const hasServerData = useRef(false);
  const refresh = useCallback(() => {
    setState((s) => ({ ...s, status: s.data === undefined ? 'loading' : s.status, error: null }));
    setAttempt((a) => a + 1);
  }, []);

  useEffect(() => {
    if (!subscribe) return;
    let active = true;
    hasServerData.current = false;

    if (cacheKey) {
      readCache<T>(cacheKey).then((entry) => {
        if (!active || !entry || hasServerData.current) return;
        setState({ status: 'ready', data: entry.data, error: null, isStale: true, lastUpdated: entry.savedAt });
      });
    }

    const onError = (error: unknown) => {
      if (!active) return;
      const message = toUserMessage(error);
      setState((s) =>
        s.data !== undefined
          ? { ...s, status: 'ready', isStale: true, error: message }
          : { status: 'error', data: undefined, error: message, isStale: false, lastUpdated: null },
      );
    };

    let unsubscribe: Unsubscribe = () => {};
    try {
      unsubscribe = subscribe(({ data, fromCache }) => {
        if (!active) return;
        if (fromCache) {
          // Not confirmed by the server (offline). Keep any cached copy.
          setState((s) =>
            s.data !== undefined
              ? { ...s, isStale: true }
              : { status: 'ready', data, error: null, isStale: true, lastUpdated: null },
          );
          return;
        }
        hasServerData.current = true;
        const now = Date.now();
        setState({ status: 'ready', data, error: null, isStale: false, lastUpdated: now });
        if (cacheKey) void writeCache(cacheKey, data, now);
      }, onError);
    } catch (error) {
      // e.g. Supabase not configured: show the error state instead of crashing.
      onError(error);
    }
    return () => {
      active = false;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, attempt, subscribe === null, ...deps]);

  return { ...state, refresh };
}
