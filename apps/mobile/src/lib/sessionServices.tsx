import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, type ReactNode } from 'react';
import type { QueueableOperation } from '@isf/shared';
import { callFunction } from './supabase';
import { registerForPush } from './notifications';
import { WriteQueueProvider } from './offline';

/**
 * Per-session services: the offline write queue (scoped to the user) and push
 * registration. Mounted only while signed in.
 */
export function SessionServices({ uid, inboxHref, children }: { uid: string; inboxHref: string; children: ReactNode }) {
  const router = useRouter();
  const send = useCallback(
    (name: QueueableOperation, payload: Record<string, unknown>) =>
      callFunction<Record<string, unknown>, unknown>(name, payload),
    [],
  );

  useEffect(() => {
    let active = true;
    let stop: (() => void) | null = null;
    void registerForPush(uid, () => router.push(inboxHref as Href)).then((reg) => {
      if (!active) reg?.stop();
      else stop = reg?.stop ?? null;
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [uid, inboxHref, router]);

  return (
    <WriteQueueProvider uid={uid} send={send}>
      {children}
    </WriteQueueProvider>
  );
}
