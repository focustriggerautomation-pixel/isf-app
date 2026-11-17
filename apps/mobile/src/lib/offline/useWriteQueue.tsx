import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { QueueableOperation } from '@isf/shared';
import { AppError, toAppError } from '../errors';
import { onReconnect } from './network';
import { WriteQueue, type QueuedOperation, type Sender } from './queue';

export type SubmitResult<T> = { status: 'done'; result: T } | { status: 'queued'; item: QueuedOperation };

interface WriteQueueContextValue {
  items: QueuedOperation[];
  /** Run online; when the network is unavailable, queue for later (eligible operations only). */
  submit: <T>(name: QueueableOperation, payload: QueuedOperation['payload'], label: string) => Promise<SubmitResult<T>>;
  flush: () => Promise<void>;
  retry: (operationId: string) => Promise<void>;
  discard: (operationId: string) => Promise<void>;
  clear: () => Promise<void>;
}

const Ctx = createContext<WriteQueueContextValue | null>(null);

export function WriteQueueProvider({ uid, send, children }: { uid: string; send: Sender; children: ReactNode }) {
  const queue = useMemo(() => new WriteQueue(uid, send), [uid, send]);
  const [items, setItems] = useState<QueuedOperation[]>([]);

  useEffect(() => {
    const unsubscribe = queue.subscribe(setItems);
    void queue.load().then(() => queue.flush());
    const stopReconnect = onReconnect(() => void queue.flush());
    return () => {
      unsubscribe();
      stopReconnect();
    };
  }, [queue]);

  const value = useMemo<WriteQueueContextValue>(
    () => ({
      items,
      async submit<T>(name: QueueableOperation, payload: QueuedOperation['payload'], label: string) {
        try {
          const result = (await send(name, payload)) as T;
          return { status: 'done', result };
        } catch (error) {
          const appError = toAppError(error);
          if (!appError.retryable) throw appError;
          // Never report an unconfirmed write as done (§12.3): it is queued.
          const item = await queue.enqueue(name, payload, label);
          return { status: 'queued', item };
        }
      },
      flush: () => queue.flush(),
      retry: (id) => queue.retry(id),
      discard: (id) => queue.discard(id),
      clear: () => queue.clear(),
    }),
    [items, queue, send],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOptionalWriteQueue(): WriteQueueContextValue | null {
  return useContext(Ctx);
}

export function useWriteQueue(): WriteQueueContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new AppError('WriteQueueProvider missing', 'app/internal');
  return ctx;
}
