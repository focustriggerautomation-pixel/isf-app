/**
 * Uniform UI state for anything loaded from the backend or cache (§6.1:
 * loading, data, empty, stale or error).
 */
export type ResourceStatus = 'loading' | 'ready' | 'error';

export interface Resource<T> {
  status: ResourceStatus;
  data: T | undefined;
  /** User-facing error message (never raw backend errors). */
  error: string | null;
  /** True when `data` came from the offline cache or the last refresh failed. */
  isStale: boolean;
  /** Epoch ms when `data` was last confirmed by the server. */
  lastUpdated: number | null;
  refresh: () => void;
}
