import { useMemo } from 'react';
import { FUNCTION_NAMES, type CreateAssistanceRequestInput } from '@isf/shared';
import { useSession } from '@/features/auth';
import { newOperationId } from '@/lib/ids';
import { cacheKey, useCachedLiveQuery, useWriteQueue } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { AssistanceModel, AssistanceScope } from '../models';
import { assistanceRepository } from '../repository';

export function useAssistanceRequests(scope: AssistanceScope, teamId?: string): Resource<AssistanceModel[]> {
  const { uid } = useSession();
  const subscribe = useMemo(() => assistanceRepository.subscribe(scope, uid, teamId), [scope, uid, teamId]);
  return useCachedLiveQuery({
    cacheKey: scope === 'mine' || scope === 'assigned' ? cacheKey(uid, `assistance.${scope}`) : null,
    subscribe,
    deps: [scope, uid, teamId],
  });
}

/** Raising a request is queueable: offline submissions sync later with the same operationId (§12.3). */
export function useCreateAssistanceRequest() {
  const queue = useWriteQueue();
  return (input: Omit<CreateAssistanceRequestInput, 'operationId'>) =>
    queue.submit<{ requestId: string }>(
      FUNCTION_NAMES.createAssistanceRequest,
      { ...input, operationId: newOperationId() },
      `Help request: ${input.description.slice(0, 40)}`,
    );
}
