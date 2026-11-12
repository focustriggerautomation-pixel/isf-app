/**
 * Where Help Desk packs are written and how they are signed (HDP-06 section 3). Production writes
 * to the private Storage bucket with the service role inside the Edge Function; tests use memory.
 */
export interface PackStore {
  /** Write a new file. Paths are never reused, so an existing file is an error, not an overwrite. */
  put(path: string, body: string): Promise<void>;
}

export interface HelpdeskPackConfig {
  store: PackStore;
  /** HELPDESK_PACK_SECRET: HMAC key shared with the Help Desk pack loader. */
  secret: string;
  /** Production refuses a pack without support contacts and the urgent-safety route (R-03). */
  production: boolean;
}

let current: HelpdeskPackConfig | null = null;

export function setHelpdeskPackConfig(config: HelpdeskPackConfig | null): void {
  current = config;
}

export const helpdeskPackConfig = (): HelpdeskPackConfig | null => current;
