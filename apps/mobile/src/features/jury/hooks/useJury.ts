import { useMemo } from 'react';
import { useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { ImportCandidateModel, JurorModel, JuryRoundBundle, JuryRoundModel, JuryScoreModel } from '../models';
import { juryRepository as repo } from '../repository';

/** Jury data is live-only: scores are never kept in the offline cache. */
export function useJuryRounds(): Resource<JuryRoundModel[]> {
  const subscribe = useMemo(() => repo.subscribeRounds(), []);
  return useCachedLiveQuery({ subscribe });
}

export function useJuryRound(roundId: string | null): Resource<JuryRoundBundle | null> {
  const subscribe = useMemo(() => (roundId ? repo.subscribeRound(roundId) : null), [roundId]);
  return useCachedLiveQuery({ subscribe, deps: [roundId] });
}

export function useMyJuryScores(uid: string): Resource<JuryScoreModel[]> {
  const subscribe = useMemo(() => repo.subscribeMyScores(uid), [uid]);
  return useCachedLiveQuery({ subscribe, deps: [uid] });
}

export function useJuryEntryCounts(): Resource<Record<string, number>> {
  const subscribe = useMemo(() => repo.subscribeEntryCounts(), []);
  return useCachedLiveQuery({ subscribe });
}

export function useJurors(): Resource<JurorModel[]> {
  const subscribe = useMemo(() => repo.subscribeJurors(), []);
  return useCachedLiveQuery({ subscribe });
}

export function useImportCandidates(): Resource<ImportCandidateModel[]> {
  const subscribe = useMemo(() => repo.subscribeImportCandidates(), []);
  return useCachedLiveQuery({ subscribe });
}
