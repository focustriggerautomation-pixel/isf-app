import { HELPDESK_PACK_BUCKET } from '@isf/shared';
import type { PackStore } from '../core/helpdeskPackConfig';

/** The subset of the supabase-js Storage API used here. */
interface SupabaseStorageApi {
  from(bucket: string): {
    upload(
      path: string,
      body: Blob,
      options: { contentType: string; upsert: boolean },
    ): Promise<{ error: { message?: string } | null }>;
  };
}

/** Help Desk packs in the private Storage bucket, written with the service role (Edge Function only). */
export function supabasePackStore(storage: SupabaseStorageApi): PackStore {
  return {
    async put(path, body) {
      const { error } = await storage
        .from(HELPDESK_PACK_BUCKET)
        .upload(path, new Blob([body], { type: 'application/json' }), {
          contentType: 'application/json',
          upsert: false, // a version is written once; never overwrite
        });
      if (error) throw new Error(`pack upload failed: ${error.message ?? 'unknown error'}`);
    },
  };
}
