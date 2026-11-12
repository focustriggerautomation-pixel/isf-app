/**
 * Ports over Supabase's HTTP APIs (HD-18): the data API (PostgREST) and the api function, never a direct
 * Postgres connection, so 3,000 concurrent requests cannot exhaust database connections (HDP-30
 * P-04). helpdesk.* is reached with HELPDESK_SERVICE_KEY (role helpdesk_service, no rights on
 * public); the lookup, whoami and help-request calls use the user's own token.
 */
import type { HelpdeskMode } from '@isf/shared/src/helpdesk/modes';
import { packPath, type HelpdeskAudience, type LookupKind } from '@isf/shared/src/helpdesk/pack';
import type {
  ActivateOutcome,
  CounterBatch,
  FailureRow,
  GoldenQuestion,
  OpsPorts,
  Release,
  WaInbound,
  WaOutbound,
  WaSession,
  WaTakeover,
} from '../types';

export interface SupabaseConfig {
  url: string;
  /** Publishable (anon) key: the gateway needs it on every call. */
  anonKey: string;
  /** JWT for the helpdesk_service role (HDP-19 HELPDESK_SERVICE_KEY). */
  serviceKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function supabasePorts(cfg: SupabaseConfig): OpsPorts {
  const f = cfg.fetch ?? fetch;
  const call = async (path: string, init: RequestInit & { profile?: string; bearer: string; timeoutMs?: number }) => {
    const headers = new Headers(init.headers);
    headers.set('apikey', cfg.anonKey);
    headers.set('authorization', `Bearer ${init.bearer}`);
    if (init.profile)
      headers.set(init.method && init.method !== 'GET' ? 'content-profile' : 'accept-profile', init.profile);
    if (init.body) headers.set('content-type', 'application/json');
    const res = await f(`${cfg.url}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(init.timeoutMs ?? cfg.timeoutMs ?? 5000),
    });
    if (!res.ok) throw new HttpError(res.status, `${path.split('?')[0]} ${res.status}`);
    return res;
  };
  const svc = { bearer: cfg.serviceKey, profile: 'helpdesk' };
  const rpc = (fn: string, args: unknown) =>
    call(`/rest/v1/rpc/${fn}`, { ...svc, method: 'POST', body: JSON.stringify(args) });
  const rows = async <T>(path: string) =>
    (await (await call(`/rest/v1/${path}`, { ...svc, method: 'GET' })).json()) as T;
  const enc = encodeURIComponent;
  const toRelease = (r: {
    event_id: string;
    pack_version: number;
    path: string;
    status: Release['status'];
    built_at: string;
  }): Release => ({
    eventId: r.event_id,
    packVersion: r.pack_version,
    path: r.path,
    status: r.status,
    builtAt: r.built_at,
  });

  return {
    async activeRelease(eventId) {
      const r = await rows<{ pack_version: number }[]>(`active_packs?event_id=eq.${enc(eventId)}&select=pack_version`);
      return r[0] ? { packVersion: r[0].pack_version, path: packPath(eventId, r[0].pack_version) } : null;
    },
    async activeMode(eventId) {
      // No row means normal (HDP-11 section 4); a read failure is handled by the mode cache.
      const r = await rows<{ mode: HelpdeskMode }[]>(`runtime_modes?event_id=eq.${enc(eventId)}&select=mode`);
      return r[0]?.mode ?? 'normal';
    },
    async readPack(path) {
      // The builder's byte-identical copy in helpdesk.pack_files (Storage cannot act as this role).
      const m = /^([a-z0-9_-]+)\/v(\d+)\.json$/.exec(path);
      if (!m) throw new Error(`unexpected pack path ${path}`);
      const r = await rows<{ body: string }[]>(
        `pack_files?event_id=eq.${enc(m[1]!)}&pack_version=eq.${m[2]}&select=body`,
      );
      if (!r[0]) throw new Error(`pack file ${path} not found`);
      return r[0].body;
    },
    async whoami(token, eventId) {
      try {
        const res = await call('/rest/v1/rpc/whoami', {
          method: 'POST',
          bearer: token,
          profile: 'helpdesk_api',
          body: JSON.stringify({ event_id: eventId }),
          timeoutMs: 1500,
        });
        const r = (await res.json()) as { status: string; audience: string };
        return r.status === 'ok' ? { audience: r.audience as HelpdeskAudience } : null;
      } catch (error) {
        if (error instanceof HttpError && (error.status === 401 || error.status === 403)) return null;
        throw error;
      }
    },
    async lookup(token, kind: LookupKind, eventId) {
      const res = await call('/rest/v1/rpc/lookup', {
        method: 'POST',
        bearer: token,
        profile: 'helpdesk_api',
        body: JSON.stringify({ kind, event_id: eventId }),
        timeoutMs: 1500,
      });
      const r = (await res.json()) as { status: 'ok' | 'not_permitted'; fields: Record<string, unknown>; asOf: string };
      return { status: r.status, fields: r.fields ?? {}, asOf: r.asOf ?? null };
    },
    async createHelpRequest(token, input) {
      const res = await call('/functions/v1/api', {
        method: 'POST',
        bearer: token,
        headers: { 'x-trace-id': input.traceId },
        body: JSON.stringify({
          name: 'createAssistanceRequest',
          data: { operationId: input.operationId, description: input.description, source: 'helpdesk', channel: 'app' },
        }),
        timeoutMs: 5000,
      });
      const r = (await res.json()) as { data?: { requestId?: string } };
      if (!r.data?.requestId) throw new Error('no request id');
      return { requestId: r.data.requestId };
    },
    async addCounters(batch: CounterBatch) {
      await rpc('add_counters', { batch });
    },
    async recordFailures(failures: FailureRow[]) {
      await rpc('record_failures', { rows: failures });
    },
    async releases(eventId, status) {
      const ev = eventId ? `&event_id=eq.${enc(eventId)}` : '';
      return (
        await rows<Parameters<typeof toRelease>[0][]>(
          `pack_releases?status=eq.${status}${ev}&select=event_id,pack_version,path,status,built_at&order=pack_version.desc&limit=50`,
        )
      ).map(toRelease);
    },
    async activeEvents() {
      return (await rows<{ event_id: string }[]>('active_packs?select=event_id')).map((r) => r.event_id);
    },
    async activate(eventId, packVersion) {
      const res = await rpc('activate_release', { p_event_id: eventId, p_version: packVersion });
      return (await res.json()) as ActivateOutcome;
    },
    async reject(eventId, packVersion, code, detail) {
      await rpc('reject_release', { p_event_id: eventId, p_version: packVersion, p_code: code, p_detail: detail });
    },
    async supersede(eventId, packVersion) {
      await rpc('supersede_release', { p_event_id: eventId, p_version: packVersion });
    },
    async goldenQuestions(eventId) {
      const r = await rows<
        { id: string; question: string; channel: string; audience: string; expect: string; answer_id: string | null }[]
      >(`golden_questions?event_id=eq.${enc(eventId)}&select=id,question,channel,audience,expect,answer_id`);
      return r.map((q) => ({ ...q, answerId: q.answer_id }) as unknown as GoldenQuestion);
    },
    async saveScan(row) {
      await call('/rest/v1/scan_runs', {
        ...svc,
        method: 'POST',
        body: JSON.stringify({ event_id: row.eventId, results: row.results, overall: row.overall }),
      });
    },
    async failureCounts(minutes) {
      return (await (await rpc('failure_counts', { minutes })).json()) as Record<string, number>;
    },
    async rateHit(keyHash, windowSeconds, limit) {
      const res = await rpc('rate_hit', { p_key: keyHash, p_window_seconds: windowSeconds, p_limit: limit });
      return (await res.json()) === true;
    },
    async waStoreInbound(row) {
      const res = await rpc('wa_store_inbound', {
        p_id: row.metaMessageId,
        p_hash: row.numberHash,
        p_payload: row.payload,
        p_trace: row.traceId,
      });
      return (await res.json()) === true;
    },
    async waClaimInbound(id) {
      return (await (await rpc('wa_claim_inbound', { p_id: id })).json()) === true;
    },
    async waClaimStale(olderThanSeconds, limit) {
      return (await (
        await rpc('wa_claim_stale', { p_older_seconds: olderThanSeconds, p_limit: limit })
      ).json()) as WaInbound[];
    },
    async waFinishInbound(id, status) {
      await rpc('wa_finish_inbound', { p_id: id, p_status: status });
    },
    async waGetSession(hash) {
      return ((await (await rpc('wa_get_session', { p_hash: hash })).json()) as WaSession | null) ?? null;
    },
    async waPutSession(session) {
      await rpc('wa_put_session', { p: session });
    },
    async waEnqueue(toNumber, body) {
      return Number(await (await rpc('wa_enqueue', { p_to: toNumber, p_body: body })).json());
    },
    async waClaimOutbound(limit) {
      return (await (await rpc('wa_claim_outbound', { p_limit: limit })).json()) as WaOutbound[];
    },
    async waMarkOutbound(id, status) {
      await rpc('wa_mark_outbound', { p_id: id, p_status: status });
    },
    async waQueueStats() {
      return (await (await rpc('wa_queue_stats', {})).json()) as {
        inbound: number;
        oldestInboundSeconds: number;
        outbound: number;
        oldestOutboundSeconds: number;
      };
    },
    async waSetOptOut(hash, optedOut) {
      await rpc('wa_set_opt_out', { p_hash: hash, p_opted_out: optedOut });
    },
    async currentEventId() {
      return ((await (await rpc('current_event_id', {})).json()) as string | null) ?? null;
    },
    async waTakeoverOpen(hash) {
      return ((await (await rpc('wa_takeover_open', { p_hash: hash })).json()) as WaTakeover | null) ?? null;
    },
    async waTakeoverRequest(eventId, hash, toNumber) {
      return (await (
        await rpc('wa_takeover_request', { p_event: eventId, p_hash: hash, p_to: toNumber })
      ).json()) as WaTakeover & { created: boolean };
    },
    async waTakeoverAddIn(id, body) {
      return (await (await rpc('wa_takeover_add_in', { p_id: id, p_body: body })).json()) as boolean;
    },
    async waTakeoverStats() {
      return (await (await rpc('wa_takeover_stats', {})).json()) as {
        open: number;
        oldestOpenSeconds: number;
        overdue: number;
      };
    },
  };
}
