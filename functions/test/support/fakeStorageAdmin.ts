import type { StorageAdmin } from '../../src/core/storageAdmin';
import { db } from '../../src/core/db';

/** In-process stand-in for the Storage API: deletes the rows the way the API may (bypassing protect_delete). */
export function fakeStorageAdmin(): StorageAdmin & { removed: string[] } {
  const removed: string[] = [];
  return {
    removed,
    async remove(bucket, paths) {
      if (paths.length === 0) return;
      await db().transaction(async (tx) => {
        await tx.query(`select set_config('storage.allow_delete_query', 'true', true)`);
        await tx.query(`delete from storage.objects where bucket_id = $1 and name = any($2::text[])`, [
          bucket,
          [...paths],
        ]);
      });
      removed.push(...paths.map((p) => `${bucket}/${p}`));
    },
  };
}
