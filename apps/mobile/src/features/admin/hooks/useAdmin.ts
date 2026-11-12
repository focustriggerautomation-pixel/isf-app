import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DashboardStats, Role } from '@isf/shared';
import { toUserMessage } from '@/lib/errors';
import { useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { AdminUserModel, AuditEntryModel, ExportJobModel } from '../models';
import { adminRepository as repo } from '../repository';

/** Admin data is live-only: it is never written to the offline cache (§12.1). */
export function useUsers(roles: readonly Role[] | null, email: string | null = null): Resource<AdminUserModel[]> {
  const key = `${roles?.join(',') ?? '*'}|${email ?? ''}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const subscribe = useMemo(() => repo.subscribeUsers({ roles, email }), [key]);
  return useCachedLiveQuery({ subscribe, deps: [key] });
}

export function useUser(uid: string | null): Resource<AdminUserModel | null> {
  const subscribe = useMemo(() => (uid ? repo.subscribeUser(uid) : null), [uid]);
  return useCachedLiveQuery({ subscribe, deps: [uid] });
}

export function useAuditLog(entityType: string | null, entityId: string | null = null): Resource<AuditEntryModel[]> {
  const subscribe = useMemo(() => repo.subscribeAudit({ entityType, entityId }), [entityType, entityId]);
  return useCachedLiveQuery({ subscribe, deps: [entityType, entityId] });
}

export function useExportJobs(): Resource<ExportJobModel[]> {
  const subscribe = useMemo(() => repo.subscribeExportJobs(), []);
  return useCachedLiveQuery({ subscribe, deps: [] });
}

/** Dashboard figures come from a function call, refreshed on demand. */
export function useDashboard(): Resource<DashboardStats> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<Resource<DashboardStats>, 'refresh'>>({
    status: 'loading',
    data: undefined,
    error: null,
    isStale: false,
    lastUpdated: null,
  });
  const refresh = useCallback(() => {
    setState((s) => ({ ...s, status: s.data ? s.status : 'loading', error: null }));
    setAttempt((a) => a + 1);
  }, []);

  useEffect(() => {
    let active = true;
    repo
      .dashboard()
      .then((data) => {
        if (active) setState({ status: 'ready', data, error: null, isStale: false, lastUpdated: Date.now() });
      })
      .catch((e: unknown) => {
        if (!active) return;
        const error = toUserMessage(e);
        setState((s) => (s.data ? { ...s, error, isStale: true } : { ...s, status: 'error', error }));
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  return { ...state, refresh };
}
