/** Test packs and in-memory ports for the Help Desk engine. Synthetic content only. */
import type { HelpdeskMode } from '@isf/shared/src/helpdesk/modes';
import {
  HELPDESK_TEMPLATE_KEYS,
  packPath,
  packSigningInput,
  searchTokens,
  type PackAnswerItem,
  type PackBody,
  type PackScope,
} from '@isf/shared/src/helpdesk/pack';
import { LookupBreaker } from '../../src/helpdesk/engine/s08-lookup';
import type { EngineDeps } from '../../src/helpdesk/engine/pipeline';
import { Counters } from '../../src/helpdesk/ops/counters';
import { hmacSha256Hex, sha256Hex } from '../../src/helpdesk/pack/crypto';
import { validatePack } from '../../src/helpdesk/pack/validate';
import type {
  ActivateOutcome,
  WaInbound,
  WaOutbound,
  WaSession,
  CounterBatch,
  FailureRow,
  GoldenQuestion,
  HelpdeskRequest,
  LoadedPack,
  LookupResult,
  OpsPorts,
  Release,
} from '../../src/helpdesk/types';

export const EVENT_ID = 'test-event-2026';
export const SECRET = 'test-pack-secret';
const T = '2026-11-01T10:00:00.000Z';

export const answer = (
  over: Partial<PackAnswerItem> & { answerId: string; q: string[]; a: string | null },
): PackAnswerItem => {
  const { q, a, ...rest } = over;
  return {
    intent: `faq.${over.answerId}`,
    audience: ['public'],
    category: null,
    questions: { en: q },
    answer: { en: a },
    sourceRef: `faq:${over.answerId}`,
    status: 'confirmed',
    timeSensitive: false,
    updatedAt: T,
    validUntil: null,
    requiresLookup: null,
    ownerRole: null,
    ...rest,
  };
};

export function body(over: Partial<PackBody> = {}): PackBody {
  const answers = over.answers ?? [
    answer({ answerId: 'venue', q: ['Where is the event held?', 'venue location'], a: 'At the main campus hall.' }),
    answer({
      answerId: 'lunch',
      q: ['When is lunch?', 'lunch time'],
      a: 'Lunch is served from 13:00.',
      timeSensitive: true,
      validUntil: '2099-01-01T00:00:00.000Z',
    }),
    answer({ answerId: 'parking-car', q: ['Is there car parking?'], a: 'Car parking is at gate 2.' }),
    answer({ answerId: 'parking-bike', q: ['Is there bike parking?'], a: 'Bike parking is at gate 3.' }),
    answer({
      answerId: 'staff-briefing',
      q: ['When is the staff briefing?'],
      a: 'Staff briefing is at 08:00.',
      audience: ['staff'],
    }),
    answer({
      answerId: 'reg-status',
      intent: 'registration.status',
      q: ['What is my registration status?', 'my registration status'],
      a: 'Your registration is {status} (reference {referenceCode}).',
      audience: ['attendee'],
      requiresLookup: 'registration.status',
    }),
  ];
  const content = over.content ?? [
    {
      id: 'event.travel',
      type: 'travel' as const,
      text: { en: 'Trains stop at the city station; shuttle buses run to campus every 30 minutes.' },
      audience: ['public' as const],
      status: 'published' as const,
      updatedAt: T,
      validUntil: null,
    },
  ];
  const docs = [
    ...answers.map((a) => ({
      ref: a.answerId,
      kind: 'answer' as const,
      text: [...Object.values(a.questions).flat(), ...Object.values(a.answer)].join(' '),
    })),
    ...content.map((c) => ({ ref: c.id, kind: 'content' as const, text: Object.values(c.text).join(' ') })),
  ];
  const terms: Record<string, number[]> = {};
  docs.forEach((d, i) => {
    for (const t of searchTokens(d.text)) (terms[t] ??= []).push(i);
  });
  return {
    event: {
      id: EVENT_ID,
      name: 'Test Event',
      edition: null,
      organiser: 'Organiser',
      host: 'Host',
      timezone: 'Asia/Kolkata',
      startDate: '2026-12-17',
      endDate: '2026-12-20',
      status: 'published',
      languages: ['en'],
      defaultLanguage: 'en',
      websiteUrl: null,
      registrationUrl: null,
    },
    branding: { displayName: 'AI Help Desk', greeting: { en: 'Hello.' }, disclosure: { en: 'Automated.' } },
    contacts: {
      support: [
        { label: 'Help desk', phone: '+91 90000 11111', email: 'help@example.test', hours: '9-18', languages: ['en'] },
      ],
      safetyRoute: { en: 'Go to the nearest volunteer or call +91 90000 22222.' },
      emergencyGuidance: { en: 'In an emergency call 112.' },
    },
    answers,
    content,
    schedule: [],
    venues: [],
    announcements: [],
    quickPrompts: [{ id: 'qp-venue', audience: ['public'], text: { en: 'Where is the event held?' } }],
    synonyms: [{ intent: 'faq.lunch', phrases: { en: ['food break', 'when do we eat'] } }],
    templates: Object.fromEntries(HELPDESK_TEMPLATE_KEYS.map((k) => [k, { en: `[${k}]` }])),
    handover: { helpRequests: { app: true, website: false, whatsapp: false } },
    features: {
      websiteEnabled: true,
      whatsappEnabled: false,
      personalLookupsApp: true,
      personalLookupsWhatsApp: false,
      helpRequestsEnabled: true,
      aiStepEnabled: false,
      languages: ['en'],
    },
    searchIndex: { version: 1, docs: docs.map(({ ref, kind }) => ({ ref, kind })), terms },
    protectedSettings: {},
    ...over,
  };
}

/** A signed pack file exactly as the builder writes it. */
export async function signedPack(
  b: PackBody = body(),
  packVersion = 1,
  secret = SECRET,
  eventId = EVENT_ID,
  scope: PackScope = 'full',
): Promise<string> {
  const bodyJson = JSON.stringify(b);
  const contentHash = `sha256:${await sha256Hex(bodyJson)}`;
  const meta = {
    contractVersion: '1.0.0',
    eventId,
    packVersion,
    previousPackVersion: packVersion > 1 ? packVersion - 1 : null,
    builtAt: new Date().toISOString(),
    publishedBy: 'role:super_admin',
    contentHash,
    hmac: `hmac-sha256:${await hmacSha256Hex(secret, packSigningInput(eventId, packVersion, contentHash, scope))}`,
    sizeBytes: new TextEncoder().encode(bodyJson).length,
  };
  return `${JSON.stringify(meta).slice(0, -1)},"body":${bodyJson}}`;
}

export async function loaded(b: PackBody = body(), v = 1): Promise<LoadedPack> {
  const check = await validatePack(await signedPack(b, v), { secret: SECRET, eventId: EVENT_ID });
  if (!check.ok) throw new Error(check.detail);
  return check.pack;
}

/** In-memory stand-in for Supabase: records every call so tests can assert what was (not) written. */
export class MemoryPorts implements OpsPorts {
  files = new Map<string, string>();
  releasesList: Release[] = [];
  active = new Map<string, number>();
  golden: GoldenQuestion[] = [];
  scans: unknown[] = [];
  counterBatches: CounterBatch[] = [];
  failureRows: FailureRow[] = [];
  audiences = new Map<string, string>([
    ['token-attendee', 'attendee'],
    ['token-staff', 'staff'],
    ['token-volunteer', 'volunteer'],
  ]);
  lookupResult: LookupResult | (() => Promise<LookupResult>) = {
    status: 'ok',
    fields: { status: 'approved', referenceCode: 'ISF26-ABCDEFGH' },
    asOf: T,
  };
  lookupCalls = 0;
  helpRequests: { token: string; description: string; operationId: string }[] = [];
  helpRequestFails = false;
  failWrites = false;
  failStorage = false;
  /** The database is unreachable (HT-O04): reading the active release fails. */
  failDb = false;

  async publish(raw: string, packVersion: number, eventId = EVENT_ID, builtAt = new Date().toISOString()) {
    const path = packPath(eventId, packVersion);
    this.files.set(path, raw);
    this.releasesList.push({ eventId, packVersion, path, status: 'ready', builtAt });
  }
  mode: HelpdeskMode = 'normal';
  async activeMode() {
    if (this.failDb) throw new Error('db down');
    return this.mode;
  }
  async activeRelease(eventId: string) {
    if (this.failDb) throw new Error('db down');
    const v = this.active.get(eventId);
    return v ? { packVersion: v, path: packPath(eventId, v) } : null;
  }
  async readPack(path: string) {
    if (this.failStorage) throw new Error('storage down');
    const f = this.files.get(path);
    if (f === undefined) throw new Error('not found');
    return f;
  }
  async whoami(token: string) {
    const a = this.audiences.get(token);
    return a ? { audience: a as 'attendee' } : null;
  }
  async lookup() {
    this.lookupCalls++;
    return typeof this.lookupResult === 'function' ? this.lookupResult() : this.lookupResult;
  }
  async createHelpRequest(token: string, input: { operationId: string; description: string }) {
    if (this.helpRequestFails) throw new Error('api down');
    this.helpRequests.push({ token, ...input });
    return { requestId: 'req-1' };
  }
  async addCounters(batch: CounterBatch) {
    if (this.failWrites) throw new Error('db down');
    this.counterBatches.push(batch);
  }
  async recordFailures(rows: FailureRow[]) {
    if (this.failWrites) throw new Error('db down');
    this.failureRows.push(...rows);
  }
  async releases(eventId: string | null, status: Release['status']) {
    return this.releasesList.filter((r) => r.status === status && (eventId === null || r.eventId === eventId));
  }
  async activeEvents() {
    return [...this.active.keys()];
  }
  private set(eventId: string, v: number, status: Release['status']) {
    const r = this.releasesList.find((x) => x.eventId === eventId && x.packVersion === v);
    if (r) r.status = status;
  }
  /** Same rules as helpdesk.activate_release: monotonic, ready releases only. */
  async activate(eventId: string, v: number): Promise<ActivateOutcome> {
    const target = this.releasesList.find((x) => x.eventId === eventId && x.packVersion === v);
    if (!target) return 'not_found';
    const prev = this.active.get(eventId);
    if (prev === v) return 'already_active';
    if (prev !== undefined && prev > v) {
      if (target.status === 'ready') target.status = 'superseded';
      return 'not_newer';
    }
    if (target.status !== 'ready') return 'not_ready';
    if (prev) this.set(eventId, prev, 'superseded');
    this.set(eventId, v, 'active');
    this.active.set(eventId, v);
    return 'activated';
  }
  async reject(eventId: string, v: number) {
    this.set(eventId, v, 'rejected');
  }
  async supersede(eventId: string, v: number) {
    this.set(eventId, v, 'superseded');
  }
  async goldenQuestions(eventId: string) {
    return this.golden.filter(() => eventId === EVENT_ID);
  }
  async saveScan(row: unknown) {
    if (this.failWrites) throw new Error('db down');
    this.scans.push(row);
  }
  async failureCounts() {
    const out: Record<string, number> = {};
    for (const f of this.failureRows) out[f.code] = (out[f.code] ?? 0) + 1;
    return out;
  }

  // --- rate buckets and WhatsApp queue, with the same rules as the SQL functions
  buckets = new Map<string, number>();
  async rateHit(key: string, windowSeconds: number, limit: number) {
    const k = `${key}|${Math.floor(Date.now() / 1000 / windowSeconds)}`;
    const n = (this.buckets.get(k) ?? 0) + 1;
    this.buckets.set(k, n);
    return n <= limit;
  }
  inbound = new Map<string, WaInbound & { status: string }>();
  sessions = new Map<string, WaSession>();
  outbound: (WaOutbound & { status: string })[] = [];
  async waStoreInbound(row: Omit<WaInbound, 'attempts'>) {
    if (this.inbound.has(row.metaMessageId)) return false;
    this.inbound.set(row.metaMessageId, { ...row, attempts: 0, status: 'queued' });
    return true;
  }
  async waClaimInbound(id: string) {
    const r = this.inbound.get(id);
    if (!r || r.status !== 'queued') return false;
    r.status = 'processing';
    r.attempts++;
    return true;
  }
  async waClaimStale() {
    const out: WaInbound[] = [];
    for (const r of this.inbound.values()) {
      if ((r.status === 'queued' || r.status === 'processing') && r.payload) {
        r.status = 'processing';
        r.attempts++;
        out.push({ ...r });
      }
    }
    return out;
  }
  async waFinishInbound(id: string, status: 'answered' | 'failed') {
    const r = this.inbound.get(id);
    if (r) Object.assign(r, { status, payload: '' });
  }
  async waGetSession(hash: string) {
    return this.sessions.get(hash) ?? null;
  }
  async waPutSession(s: WaSession) {
    this.sessions.set(s.numberHash, { ...s });
  }
  async waEnqueue(toNumber: string, body: string) {
    const id = this.outbound.length + 1;
    this.outbound.push({ id, toNumber, body, attempts: 0, status: 'queued' });
    return id;
  }
  async waClaimOutbound(limit: number) {
    const picked = this.outbound.filter((o) => o.status === 'queued').slice(0, limit);
    for (const o of picked) Object.assign(o, { status: 'sending', attempts: o.attempts + 1 });
    return picked.map((o) => ({ ...o }));
  }
  async waMarkOutbound(id: number, status: 'sent' | 'queued' | 'failed') {
    const o = this.outbound.find((x) => x.id === id)!;
    o.status = status;
    if (status !== 'queued') o.toNumber = '';
  }
  async waQueueStats() {
    const inbound = [...this.inbound.values()].filter((r) => r.status === 'queued' || r.status === 'processing').length;
    const outbound = this.outbound.filter((o) => o.status === 'queued' || o.status === 'sending').length;
    return { inbound, oldestInboundSeconds: 0, outbound, oldestOutboundSeconds: 0 };
  }
  optOuts = new Map<string, boolean>();
  async waSetOptOut(hash: string, optedOut: boolean) {
    this.optOuts.set(hash, optedOut);
  }
  currentEvent: string | null = EVENT_ID;
  async currentEventId() {
    return this.currentEvent;
  }
  takeovers = new Map<
    string,
    {
      id: string;
      eventId: string;
      numberHash: string;
      toNumber: string;
      status: 'requested' | 'active' | 'closed';
      messages: string[];
    }
  >();
  async waTakeoverOpen(hash: string) {
    const t = [...this.takeovers.values()].find((x) => x.numberHash === hash && x.status !== 'closed');
    return t ? { id: t.id, status: t.status as 'requested' | 'active' } : null;
  }
  async waTakeoverRequest(eventId: string, numberHash: string, toNumber: string) {
    const open = await this.waTakeoverOpen(numberHash);
    if (open) return { ...open, created: false };
    const id = `takeover-${this.takeovers.size + 1}`;
    this.takeovers.set(id, { id, eventId, numberHash, toNumber, status: 'requested', messages: [] });
    return { id, status: 'requested' as const, created: true };
  }
  async waTakeoverAddIn(id: string, body: string) {
    const t = this.takeovers.get(id);
    if (!t || t.status === 'closed') return false;
    t.messages.push(body);
    return true;
  }
  async waTakeoverStats() {
    const open = [...this.takeovers.values()].filter((t) => t.status !== 'closed').length;
    return { open, oldestOpenSeconds: 0, overdue: 0 };
  }
}

export function engine(pack: LoadedPack | null, ports = new MemoryPorts()) {
  const counters = new Counters(
    ports,
    () => new Date(),
    () => {},
  );
  const deps: EngineDeps = {
    ports,
    packs: { get: async () => pack },
    modes: { get: async () => ports.mode },
    counters,
    breaker: new LookupBreaker(),
    now: () => new Date(),
  };
  return { deps, ports, counters };
}

export const ask = (text: string, over: Partial<HelpdeskRequest> = {}): HelpdeskRequest => ({
  traceId: 'trace-0001',
  channel: 'app',
  eventId: EVENT_ID,
  token: 'token-attendee',
  action: { type: 'ask', text },
  misses: 0,
  ...over,
});
