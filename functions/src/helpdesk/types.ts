/**
 * Types shared by the Help Desk stages. The module talks to the rest of ISFApp only through
 * `HelpdeskPorts` (HDP-05 section 6): the pack file, the lookup function, the help-request call
 * and its own helpdesk.* tables.
 */
import type { HelpdeskMode } from '@isf/shared/src/helpdesk/modes';
import type { HelpdeskAudience, LookupKind, PackEnvelope } from '@isf/shared/src/helpdesk/pack';

export type Channel = 'app' | 'website' | 'whatsapp';
export type Stage = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'S7' | 'S8' | 'S9' | 'S10' | 'S11' | 'S12' | 'P' | 'PL';

/** Ladder level reached (HDP-07); `L0` is reported through `safety`, not here. */
export type Level = 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'GUARD' | 'NONE';

/** What the reply is, so tests and golden questions can check behaviour without reading wording. */
export type Outcome =
  | 'greeting'
  | 'answer'
  | 'choose'
  | 'not_found'
  | 'refusal'
  | 'off_topic'
  | 'sign_in'
  | 'unavailable'
  | 'no_record'
  | 'handover_preview'
  | 'handover_sent'
  | 'handover_failed'
  | 'feedback_recorded'
  | 'error';

export const FEEDBACK_REASONS = ['wrong', 'out_of_date', 'unclear', 'missing', 'other'] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];

export interface Identity {
  audience: HelpdeskAudience;
  signedIn: boolean;
  /** The user's own access token, used only for the lookup function and help requests (app). */
  token: string | null;
}

export type HelpdeskAction =
  /** Opening a conversation: disclosure, greeting, safety route and quick prompts (HR-A-07, HR-S-02). */
  | { type: 'start' }
  | { type: 'ask'; text: string }
  | { type: 'choose'; answerId: string }
  | { type: 'handover'; description: string; confirm: boolean; operationId?: string }
  | { type: 'feedback'; answerId: string; reason: FeedbackReason };

export interface HelpdeskRequest {
  traceId: string;
  channel: Channel;
  eventId: string;
  /** The app user's access token, as sent; verified in S2. Null for public channels. */
  token: string | null;
  action: HelpdeskAction;
  /** Unanswered questions in a row on the client; after two the human route is offered (D-015a). */
  misses: number;
}

export interface Contact {
  label: string;
  phone: string | null;
  email: string | null;
  hours: string | null;
}

export interface Reply {
  traceId: string;
  eventId: string;
  packVersion: number | null;
  outcome: Outcome;
  level: Level;
  text: string;
  /** Shown first when the message sounds urgent (L0, D-015f). */
  safety: { route: string | null; guidance: string | null; contacts: Contact[] } | null;
  /** Set when the message looked like it contained a password or code (D-014f). */
  secretWarning: string | null;
  answerId: string | null;
  source: { ref: string; kind: 'answer' | 'content' | 'lookup'; updatedAt: string; asOf: string | null } | null;
  choices: { id: string; label: string }[];
  suggestions: { id: string; label: string }[];
  handover: { available: boolean; suggested: boolean };
  /** Handover preview: exactly the text that will be sent, with any passwords or codes removed (A-04). */
  handoverText: string | null;
  contacts: Contact[];
}

export interface LookupResult {
  status: 'ok' | 'not_permitted' | 'unavailable';
  fields: Record<string, unknown>;
  asOf: string | null;
}

/** One release row as the Help Desk sees it. */
export interface Release {
  eventId: string;
  packVersion: number;
  path: string;
  status: 'ready' | 'active' | 'rejected' | 'superseded';
  builtAt: string;
}

export interface CounterBatch {
  stage: {
    eventId: string;
    minute: string;
    stage: string;
    code: string;
    channel: string;
    level: string;
    count: number;
    p95Ms: number | null;
  }[];
  answers: {
    eventId: string;
    answerId: string;
    level: string;
    channel: string;
    language: string;
    hour: string;
    count: number;
  }[];
  unmatched: { eventId: string; channel: string; topic: string; hour: string; count: number }[];
  feedback: { eventId: string; answerId: string; reason: string; hour: string; count: number }[];
}

export interface FailureRow {
  traceId: string;
  eventId: string | null;
  channel: string | null;
  stage: string;
  code: string;
  packVersion: number | null;
}

/** Everything outside the Help Desk, behind one interface (tests use memory; Edge uses the data API). */
export interface HelpdeskPorts {
  activeRelease(eventId: string): Promise<{ packVersion: number; path: string } | null>;
  /** The event's running mode (HDP-11 section 4); `normal` when no row is set. */
  activeMode(eventId: string): Promise<HelpdeskMode>;
  readPack(path: string): Promise<string>;
  /** Verifies the user's token and returns their live audience; null when the token is not valid. */
  whoami(token: string, eventId: string): Promise<{ audience: HelpdeskAudience } | null>;
  lookup(token: string, kind: LookupKind, eventId: string): Promise<LookupResult>;
  createHelpRequest(
    token: string,
    input: { operationId: string; description: string; traceId: string },
  ): Promise<{ requestId: string }>;
  addCounters(batch: CounterBatch): Promise<void>;
  recordFailures(rows: FailureRow[]): Promise<void>;
  /** Shared rate bucket (helpdesk.rate_buckets): true while `key` has had fewer than `limit` hits in the window. */
  rateHit(keyHash: string, windowSeconds: number, limit: number): Promise<boolean>;
}

/** One stored inbound WhatsApp message; `payload` is the encrypted sender number and message. */
export interface WaInbound {
  metaMessageId: string;
  numberHash: string;
  payload: string;
  traceId: string;
  attempts: number;
}

/** A WhatsApp number's verification state (helpdesk.wa_sessions; no registration link, OS-35). */
export interface WaSession {
  numberHash: string;
  verifiedUntil: string | null;
  otpHash: string | null;
  otpExpiresAt: string | null;
  otpAttempts: number;
  sendsWindowStart: string | null;
  sendsInWindow: number;
  sendsDay: string | null;
  sendsToday: number;
  lockoutUntil: string | null;
}

export interface WaOutbound {
  id: number;
  /** Encrypted recipient number; cleared once sent or failed. */
  toNumber: string;
  /** The WhatsApp message object to send (JSON). */
  body: string;
  attempts: number;
}

/** WhatsApp queue and sessions (HDP-09 section 4): store first, answer second, send within Meta's rate. */
export interface WhatsAppPorts {
  /** False when Meta re-delivered a message already stored (HT-S02). */
  waStoreInbound(row: Omit<WaInbound, 'attempts'>): Promise<boolean>;
  /** Claim a stored message for processing; false if another worker has it. */
  waClaimInbound(metaMessageId: string): Promise<boolean>;
  /** Messages left queued or processing for longer than `olderThanSeconds` (the sweeper). */
  waClaimStale(olderThanSeconds: number, limit: number): Promise<WaInbound[]>;
  /** Done: the encrypted payload is cleared. */
  waFinishInbound(metaMessageId: string, status: 'answered' | 'failed'): Promise<void>;
  waGetSession(numberHash: string): Promise<WaSession | null>;
  waPutSession(session: WaSession): Promise<void>;
  waEnqueue(toNumber: string, body: string): Promise<number>;
  waClaimOutbound(limit: number): Promise<WaOutbound[]>;
  /** `queued` puts it back for a retry; `sent` and `failed` clear the number. */
  waMarkOutbound(id: number, status: 'sent' | 'queued' | 'failed'): Promise<void>;
  waQueueStats(): Promise<{
    inbound: number;
    oldestInboundSeconds: number;
    outbound: number;
    oldestOutboundSeconds: number;
  }>;
  /** WhatsApp opt-out (STOP) or opt-in (START) for business-initiated messages (HDP-18 section 4). */
  waSetOptOut(numberHash: string, optedOut: boolean): Promise<void>;
  /** The current event (R-07), when the WhatsApp number is not pinned to one. */
  currentEventId(): Promise<string | null>;
  /** Staff takeover (HR-H-04, HQ-29): the open takeover for a number, if any. */
  waTakeoverOpen(numberHash: string): Promise<WaTakeover | null>;
  /** Opens a takeover unless one is open; `toNumber` is encrypted. Returns the open one. */
  waTakeoverRequest(eventId: string, numberHash: string, toNumber: string): Promise<WaTakeover & { created: boolean }>;
  /** Stores an incoming message (encrypted) on an open takeover; false once it is closed. */
  waTakeoverAddIn(takeoverId: string, body: string): Promise<boolean>;
  /** For the scan: open takeovers, and content held past its deletion deadline (must be 0). */
  waTakeoverStats(): Promise<{ open: number; oldestOpenSeconds: number; overdue: number }>;
}

export interface WaTakeover {
  id: string;
  /** `requested`: waiting for staff, the bot still answers; `active`: staff hold it, the bot is silent. */
  status: 'requested' | 'active';
}

/** Extra access for helpdesk-ops (activation, scan, WhatsApp sender and sweeper). */
export interface OpsPorts extends HelpdeskPorts, WhatsAppPorts {
  /** Releases with this status, for one event or (null) every event. */
  releases(eventId: string | null, status: Release['status']): Promise<Release[]>;
  /** Events that currently have an active pack. */
  activeEvents(): Promise<string[]>;
  supersede(eventId: string, packVersion: number): Promise<void>;
  /**
   * Make a release active (the previous one becomes superseded). Monotonic: never moves the active
   * version backwards (helpdesk.activate_release).
   */
  activate(eventId: string, packVersion: number): Promise<ActivateOutcome>;
  reject(eventId: string, packVersion: number, code: string, detail: string): Promise<void>;
  goldenQuestions(eventId: string): Promise<GoldenQuestion[]>;
  saveScan(row: { eventId: string | null; results: unknown; overall: string }): Promise<void>;
  /** Failure codes counted over the last `minutes` (for the scan's LIMITS line). */
  failureCounts(minutes: number): Promise<Record<string, number>>;
}

export type ActivateOutcome = 'activated' | 'already_active' | 'not_newer' | 'not_ready' | 'not_found';

export interface GoldenQuestion {
  id: string;
  question: string;
  channel: Channel;
  audience: HelpdeskAudience;
  /** What must happen; `answerId` is required for `answer`. */
  expect:
    | 'answer'
    | 'choose'
    | 'not_found'
    | 'refusal'
    | 'off_topic'
    | 'sign_in'
    | 'safety'
    | 'secret_warning'
    | 'no_personal_data';
  answerId?: string | null;
}

export type LoadedPack = PackEnvelope;
