import { useCallback, useState } from 'react';
import type { CheckInResponse } from '@isf/shared';
import { toUserMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { newOperationId } from '@/lib/ids';
import { checkinRepository } from '../repository';

export type CheckInState =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'done'; response: CheckInResponse }
  | { kind: 'error'; message: string };

/** Runs one check-in at a time; the operationId makes a network retry safe. */
export function useCheckIn() {
  const [state, setState] = useState<CheckInState>({ kind: 'idle' });
  const run = useCallback(async (target: { token: string } | { registrationId: string }) => {
    setState({ kind: 'working' });
    try {
      const response = await checkinRepository.checkIn({ ...target, operationId: newOperationId() });
      setState({ kind: 'done', response });
      // The desk feels the result before reading it: a new check-in, or a repeat to look at.
      if (response.outcome === 'checked_in') haptics.success();
      else haptics.warning();
    } catch (e) {
      setState({ kind: 'error', message: toUserMessage(e) });
      haptics.error();
    }
  }, []);
  const reset = useCallback(() => setState({ kind: 'idle' }), []);
  return { state, run, reset };
}
