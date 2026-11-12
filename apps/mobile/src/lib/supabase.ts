/**
 * Supabase client initialisation (env-based). Only feature repositories import
 * from here. The URL and anon key identify the project but grant nothing:
 * every read is limited by row-level security and every privileged write goes
 * through the `api` Edge Function. No service-role key ever ships in the app
 * (§14.3).
 */
import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import type { FunctionName } from '@isf/shared';
import { appEnv } from './env';
import { AppError, toAppError } from './errors';
import { sessionStorage } from './sessionStorage';

let client: SupabaseClient | null = null;

/** Tests only: use a stand-in client. */
export function setSupabaseClientForTests(next: SupabaseClient | null): void {
  client = next;
}

export function getSupabase(): SupabaseClient {
  if (client) return client;
  if (!appEnv.supabaseUrl || !appEnv.supabaseAnonKey) {
    throw new Error(
      'Supabase is not configured: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env (see .env.example).',
    );
  }
  client = createClient(appEnv.supabaseUrl, appEnv.supabaseAnonKey, {
    auth: {
      // Tokens live in the OS keystore on phones (lib/sessionStorage).
      storage: sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  // Refresh the session only while the app is in the foreground (Supabase's RN guidance).
  if (Platform.OS !== 'web') {
    AppState.addEventListener('change', (state) => {
      if (state === 'active') client?.auth.startAutoRefresh();
      else client?.auth.stopAutoRefresh();
    });
  }
  return client;
}

/** Table (and optional row filter, e.g. `user_id=eq.<uid>`) whose changes trigger a reload. */
interface TableWatch {
  table: string;
  filter?: string;
}

let channelSeq = 0;

/**
 * R-09 Realtime budget: live updates only where second-by-second changes matter (desk scanning,
 * assistance queues and assignments, the inbox). Every other watch reloads on a timer and when the
 * app returns to the foreground, which keeps Realtime connections and messages within the plan's
 * quota (measured in load test HT-L1).
 */
export const REALTIME_TABLES: ReadonlySet<string> = new Set([
  'registrations',
  'registration_passes',
  'checkins',
  'assistance_requests',
  'assistance_updates',
  'assignments',
  'inbox',
]);
export const TIMED_REFRESH_MS = 60_000;

/**
 * Reloads of the mounted watchers that are not live (outside REALTIME_TABLES). A change the user
 * makes through the api refreshes them at once, so a screen shows its own change straight away
 * instead of up to TIMED_REFRESH_MS later (a lead added to a team, a round opened for scoring).
 */
const timedReloads = new Set<() => void>();

/** Operations that only read: they never change what another screen shows. */
const READ_ONLY_OPERATION = /^(get|list|search|export)[A-Z]/;

/** Reload every mounted non-live watcher now (coalesced with any reload already running). */
export function refreshAfterChange(): void {
  for (const reload of timedReloads) reload();
}

/**
 * Live query: load `load()` now, then reload whenever a watched table changes
 * (Supabase Realtime, filtered by RLS) or the realtime connection is
 * (re)established — so data missed while offline is fetched on reconnect.
 * Tables outside REALTIME_TABLES are reloaded every TIMED_REFRESH_MS and on
 * returning to the foreground instead (R-09). Reloads are coalesced and never overlap.
 */
export function watchTable<T>(
  tables: readonly TableWatch[],
  load: () => Promise<T>,
  onNext: (result: { data: T; fromCache: boolean }) => void,
  onError: (error: unknown) => void,
): () => void {
  const supabase = getSupabase();
  let active = true;
  let running = false;
  let again = false;

  const reload = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        const data = await load();
        if (active) onNext({ data, fromCache: false });
      } while (again && active);
    } catch (error) {
      if (active) onError(error);
    } finally {
      running = false;
    }
  };

  const live = tables.filter((t) => REALTIME_TABLES.has(t.table));
  let channel: ReturnType<SupabaseClient['channel']> | null = null;
  if (live.length) {
    channel = supabase.channel(`watch:${live.map((t) => t.table).join(',')}:${++channelSeq}`);
    for (const t of live) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: t.table, ...(t.filter ? { filter: t.filter } : {}) },
        () => void reload(),
      );
    }
    let subscribedOnce = false;
    channel.subscribe((status) => {
      // The first SUBSCRIBED follows the initial load below; later ones are reconnects.
      if (status === 'SUBSCRIBED') {
        if (subscribedOnce) void reload();
        subscribedOnce = true;
      }
    });
  }
  // Timed refresh for everything that is not live (R-09).
  const timed = live.length < tables.length;
  const timer = timed ? setInterval(() => void reload(), TIMED_REFRESH_MS) : null;
  const onChange = () => void reload();
  if (timed) timedReloads.add(onChange);
  const foreground = timed
    ? AppState.addEventListener('change', (state) => {
        if (state === 'active') void reload();
      })
    : null;
  void reload();

  return () => {
    active = false;
    if (timer) clearInterval(timer);
    timedReloads.delete(onChange);
    foreground?.remove();
    if (channel) void supabase.removeChannel(channel);
  };
}

/** Throw a PostgREST/Storage error as an AppError; return the data otherwise. */
export function unwrap<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw toAppError(result.error);
  return result.data;
}

/** Like `unwrap` for list queries: rows as an array (only null alongside an error). */
export function unwrapRows<T>(result: { data: T[] | null; error: unknown }): T[] {
  if (result.error) throw toAppError(result.error);
  return result.data ?? [];
}

/** JSON drops `undefined`; drop such keys explicitly so optional fields stay optional. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripUndefined) as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, stripUndefined(v)]),
    ) as T;
  }
  return value;
}

const TIMEOUT_MS = 30_000;

/**
 * Calls a backend operation through the `api` Edge Function and maps failures
 * to user-facing AppErrors (`functions/<code>`). Timeouts are surfaced as
 * retryable; the caller decides whether the operation may be retried (only
 * with the same operationId).
 */
export async function callFunction<TReq, TRes>(name: FunctionName, data: TReq): Promise<TRes> {
  const supabase = getSupabase();
  const { data: auth } = await supabase.auth.getSession();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${appEnv.supabaseUrl}/functions/v1/api`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: appEnv.supabaseAnonKey,
        authorization: `Bearer ${auth.session?.access_token ?? appEnv.supabaseAnonKey}`,
      },
      body: JSON.stringify({ name, data: stripUndefined(data) }),
      signal: controller.signal,
    });
  } catch (error) {
    throw controller.signal.aborted
      ? new AppError(
          'The request timed out. It may still complete — refresh before retrying.',
          'functions/deadline-exceeded',
          true,
        )
      : toAppError(error);
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as {
    data?: TRes;
    error?: { code?: string; message?: string; details?: { reason?: string } | null };
  } | null;
  if (res.ok && body && 'data' in body) {
    if (!READ_ONLY_OPERATION.test(name)) refreshAfterChange();
    return body.data as TRes;
  }
  const code =
    body?.error?.code ?? (res.status === 401 ? 'unauthenticated' : res.status >= 500 ? 'unavailable' : 'internal');
  throw toAppError({ code: `functions/${code}`, message: body?.error?.message ?? '', details: body?.error?.details });
}
