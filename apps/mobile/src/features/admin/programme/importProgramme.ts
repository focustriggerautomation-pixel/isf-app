import type { SessionDraftInput, VenueInput } from '@isf/shared';
import { SJ26_SESSIONS, SJ26_VENUES } from './sj26Programme';

/** What the import needs from the admin data layer (the real one wraps contentRepository). */
export interface ProgrammeRepo {
  existingIds(): Promise<{ venues: Set<string>; drafts: Set<string>; sessions: Set<string> }>;
  saveVenue(id: string, input: VenueInput): Promise<void>;
  saveSessionDraft(id: string, input: SessionDraftInput): Promise<void>;
}

export interface ImportResult {
  venuesAdded: number;
  draftsAdded: number;
  /** Venues and sessions left exactly as they were because they already exist. */
  skipped: number;
}

/**
 * Add the website programme as hidden venues and session drafts. Anything whose ID already exists
 * (as a venue, a draft or a published or withdrawn session) is skipped, never overwritten, so the
 * import is safe to run again. Venues go first so every draft points at an existing venue.
 */
export async function importProgramme(repo: ProgrammeRepo): Promise<ImportResult> {
  const existing = await repo.existingIds();
  let venuesAdded = 0;
  let draftsAdded = 0;
  let skipped = 0;
  for (const v of SJ26_VENUES) {
    if (existing.venues.has(v.id)) {
      skipped++;
      continue;
    }
    await repo.saveVenue(v.id, v.input);
    venuesAdded++;
  }
  for (const { id, ...draft } of SJ26_SESSIONS) {
    if (existing.drafts.has(id) || existing.sessions.has(id)) {
      skipped++;
      continue;
    }
    await repo.saveSessionDraft(id, draft);
    draftsAdded++;
  }
  return { venuesAdded, draftsAdded, skipped };
}
