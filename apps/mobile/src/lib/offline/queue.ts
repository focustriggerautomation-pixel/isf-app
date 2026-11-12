/**
 * Offline write queue (§12.3). Only operations listed in QUEUEABLE_OPERATIONS
 * may be queued; privileged actions (roles, registration status, check-in,
 * assignments, approvals, reassignment, publishing, exports) never are. Each
 * item carries its operationId so the server de-duplicates retries, and stays
 * "pending" until the server confirms it. The server re-checks permissions on
 * every sync; rejections are kept as "failed" with the server's message.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QUEUEABLE_OPERATIONS, QUEUEABLE_TASK_ACTIONS, type QueueableOperation } from '@isf/shared';
import { AppError, toAppError } from '../errors';

export type QueueStatus = 'pending' | 'syncing' | 'failed';

export interface QueuedOperation {
  operationId: string;
  name: QueueableOperation;
  payload: Record<string, unknown> & { operationId: string };
  /** Short description for the "pending sync" list. */
  label: string;
  createdAt: number;
  status: QueueStatus;
  attempts: number;
  error: string | null;
}

export type Sender = (name: QueueableOperation, payload: Record<string, unknown>) => Promise<unknown>;

const key = (uid: string) => `isf.queue.v1.${uid}`;

export function assertQueueable(name: string, payload: Record<string, unknown>): asserts name is QueueableOperation {
  if (!(QUEUEABLE_OPERATIONS as readonly string[]).includes(name)) {
    throw new AppError('This action needs a connection and cannot be saved for later.', 'app/not-queueable');
  }
  if (name === 'transitionTask' && !(QUEUEABLE_TASK_ACTIONS as readonly unknown[]).includes(payload.action)) {
    throw new AppError('This task action needs a connection.', 'app/not-queueable');
  }
  if (typeof payload.operationId !== 'string' || payload.operationId.length < 8) {
    throw new AppError('Queued operations need an operation ID.', 'app/invalid-operation');
  }
}

type Listener = (items: QueuedOperation[]) => void;

/** Persistent per-user queue with change notifications. */
export class WriteQueue {
  private items: QueuedOperation[] = [];
  private loaded = false;
  private flushing: Promise<void> | null = null;
  private listeners = new Set<Listener>();

  constructor(
    private readonly uid: string,
    private readonly send: Sender,
  ) {}

  async load(): Promise<QueuedOperation[]> {
    if (!this.loaded) {
      try {
        const raw = await AsyncStorage.getItem(key(this.uid));
        const parsed = raw ? (JSON.parse(raw) as QueuedOperation[]) : [];
        // An app restart mid-sync leaves items "syncing": retry them.
        this.items = parsed.map((i) => (i.status === 'syncing' ? { ...i, status: 'pending' } : i));
      } catch {
        this.items = [];
      }
      this.loaded = true;
    }
    return this.items;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.items);
    return () => this.listeners.delete(listener);
  }

  private async persist() {
    await AsyncStorage.setItem(key(this.uid), JSON.stringify(this.items));
    for (const l of this.listeners) l([...this.items]);
  }

  async enqueue(
    name: QueueableOperation,
    payload: QueuedOperation['payload'],
    label: string,
  ): Promise<QueuedOperation> {
    assertQueueable(name, payload);
    await this.load();
    const existing = this.items.find((i) => i.operationId === payload.operationId);
    if (existing) return existing;
    const item: QueuedOperation = {
      operationId: payload.operationId,
      name,
      payload,
      label,
      createdAt: Date.now(),
      status: 'pending',
      attempts: 0,
      error: null,
    };
    this.items.push(item);
    await this.persist();
    return item;
  }

  /** Send pending items in order. Stops at the first connectivity failure. */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      await this.load();
      for (const item of [...this.items]) {
        if (item.status !== 'pending') continue;
        item.status = 'syncing';
        item.attempts += 1;
        await this.persist();
        try {
          await this.send(item.name, item.payload);
          this.items = this.items.filter((i) => i.operationId !== item.operationId);
          await this.persist();
        } catch (error) {
          const appError = toAppError(error);
          if (appError.retryable) {
            item.status = 'pending';
            await this.persist();
            break; // still offline: keep order, try again later
          }
          item.status = 'failed';
          item.error = appError.message;
          await this.persist();
        }
      }
    })().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  async retry(operationId: string): Promise<void> {
    const item = this.items.find((i) => i.operationId === operationId);
    if (item) {
      item.status = 'pending';
      item.error = null;
      await this.persist();
    }
    await this.flush();
  }

  /** Remove a failed item the user chose to drop. */
  async discard(operationId: string): Promise<void> {
    this.items = this.items.filter((i) => !(i.operationId === operationId && i.status === 'failed'));
    await this.persist();
  }

  async clear(): Promise<void> {
    this.items = [];
    await AsyncStorage.removeItem(key(this.uid));
    for (const l of this.listeners) l([]);
  }
}
