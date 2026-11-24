/**
 * Removing files from private Storage buckets. Hosted Supabase refuses SQL deletes on
 * storage.objects (the trigger `protect_delete`), because they would leave the files behind; the
 * Storage API removes both. Production uses the Storage API with the service role (Edge Function
 * only); tests use an in-process fake over the stubbed storage.objects table.
 */
export interface StorageAdmin {
  /** Delete these objects (paths inside the bucket) and their files. Missing paths are ignored. */
  remove(bucket: string, paths: readonly string[]): Promise<void>;
}

let current: StorageAdmin | null = null;

export function setStorageAdmin(admin: StorageAdmin): void {
  current = admin;
}

export function storageAdmin(): StorageAdmin {
  if (!current) throw new Error('Storage admin is not configured');
  return current;
}
