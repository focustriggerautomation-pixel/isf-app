import { useCallback, useEffect, useMemo, useState } from 'react';
import { isRegistrantRole } from '@isf/shared';
import { useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { cacheKey, readSecure, useCachedLiveQuery, writeSecure } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { ContactModel, HistoryModel, RegistrationModel } from '../models';
import { registrationsRepository as repo } from '../repository';

export function useMyRegistration(): Resource<RegistrationModel | null> {
  const { uid } = useSession();
  const subscribe = useMemo(() => repo.subscribeMine(uid), [uid]);
  return useCachedLiveQuery({ cacheKey: cacheKey(uid, 'registration'), subscribe, deps: [uid] });
}

export function useRegistration(id: string | null): Resource<RegistrationModel | null> {
  const subscribe = useMemo(() => (id ? repo.subscribeOne(id) : null), [id]);
  return useCachedLiveQuery({ subscribe, deps: [id] });
}

export function useRegistrationContact(id: string | null): Resource<ContactModel | null> {
  const subscribe = useMemo(() => (id ? repo.subscribeContact(id) : null), [id]);
  return useCachedLiveQuery({ subscribe, deps: [id] });
}

export function useRegistrationHistory(id: string | null): Resource<HistoryModel[]> {
  const subscribe = useMemo(() => (id ? repo.subscribeHistory(id) : null), [id]);
  return useCachedLiveQuery({ subscribe, deps: [id] });
}

/**
 * Every registration (newest first, up to REGISTRATION_LIST_MAX) in one live query. Screens filter
 * by status on the device, so switching the filter is instant: no new query or Realtime channel.
 */
export const REGISTRATION_LIST_MAX = 1000;
export function useRegistrationList(): Resource<RegistrationModel[]> {
  const subscribe = useMemo(() => repo.subscribeAll(null, REGISTRATION_LIST_MAX), []);
  return useCachedLiveQuery({ subscribe });
}

/**
 * The visitor's QR token. Kept in the OS keystore (SecureStore) so the pass
 * still opens offline at the desk; never written to plain storage (§12.1).
 */
export function usePassToken(registrationId: string | null): Resource<string | null> {
  const { uid } = useSession();
  const subscribe = useMemo(() => (registrationId ? repo.subscribePassToken(registrationId) : null), [registrationId]);
  const live = useCachedLiveQuery({ subscribe, deps: [registrationId] });
  const [cached, setCached] = useState<string | null>(null);
  const secureKey = `pass.${uid}`;

  useEffect(() => {
    void readSecure(secureKey).then(setCached);
  }, [secureKey]);
  useEffect(() => {
    if (live.data && !live.isStale && live.data !== cached) void writeSecure(secureKey, live.data);
  }, [live.data, live.isStale, cached, secureKey]);

  if (live.data === undefined && cached) {
    return { ...live, status: 'ready', data: cached, isStale: true };
  }
  return live;
}

/** Accounts already asked about this session, so Home and Pass do not ask twice. */
const asked = new Set<string>();

export type ClaimState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  /** Nothing imported with this e-mail yet. */
  | { kind: 'none' }
  | { kind: 'error'; message: string };

/**
 * Registrations come from the event's Google Form, imported by staff. When a registrant
 * with no registration opens the app, ask once for the one made with their verified
 * e-mail; the server attaches it and the live registration (then the pass) follows.
 */
export function useClaimByEmail(reg: Resource<RegistrationModel | null>) {
  const { uid, role } = useSession();
  const [state, setState] = useState<ClaimState>({ kind: 'idle' });
  const missing = reg.status === 'ready' && reg.data === null && isRegistrantRole(role);
  const refresh = reg.refresh;

  const check = useCallback(() => {
    asked.add(uid);
    setState({ kind: 'checking' });
    repo.link({}).then(
      () => {
        setState({ kind: 'idle' });
        refresh();
      },
      (e: unknown) => {
        const code = (e as { code?: string }).code ?? '';
        setState(code.endsWith('not-found') ? { kind: 'none' } : { kind: 'error', message: toUserMessage(e) });
      },
    );
  }, [uid, refresh]);

  useEffect(() => {
    if (!missing || asked.has(uid)) return;
    const timer = setTimeout(check, 0);
    return () => clearTimeout(timer);
  }, [missing, uid, check]);

  return { state: missing ? state : ({ kind: 'idle' } as ClaimState), check };
}
