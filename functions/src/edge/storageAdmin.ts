import type { StorageAdmin } from '../core/storageAdmin';

/** The subset of the supabase-js Storage API used here. */
interface SupabaseStorageApi {
  from(bucket: string): {
    remove(paths: string[]): Promise<{ error: { message?: string } | null }>;
  };
}

/** The Storage API accepts a limited number of paths per request. */
const BATCH = 100;

/** Production StorageAdmin over the Supabase Storage API (service role key, Edge Functions only). */
export function supabaseStorageAdmin(storage: SupabaseStorageApi): StorageAdmin {
  return {
    async remove(bucket, paths) {
      for (let i = 0; i < paths.length; i += BATCH) {
        const { error } = await storage.from(bucket).remove(paths.slice(i, i + BATCH));
        if (error) throw new Error(`storage remove failed: ${error.message ?? 'unknown error'}`);
      }
    },
  };
}
