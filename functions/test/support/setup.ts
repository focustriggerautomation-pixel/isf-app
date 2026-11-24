/**
 * Per-file test setup: one in-process Postgres with the real migrations,
 * bound to the backend's database and auth-admin interfaces. Data is wiped
 * before every test.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { setAuthAdmin } from '../../src/core/authAdmin';
import { setDatabase } from '../../src/core/db';
import { setStorageAdmin } from '../../src/core/storageAdmin';
import { fakeAuthAdmin } from './fakeAuthAdmin';
import { fakeStorageAdmin } from './fakeStorageAdmin';
import { createTestDatabase, pgliteDatabase, resetData } from './testDb';

let pg: PGlite | null = null;

/** The current file's database (for RLS tests that need `asClient`). */
export function testPg(): PGlite {
  if (!pg) throw new Error('Test database not ready');
  return pg;
}

beforeAll(async () => {
  pg = await createTestDatabase();
  setDatabase(pgliteDatabase(pg));
  setAuthAdmin(fakeAuthAdmin());
  setStorageAdmin(fakeStorageAdmin());
});

beforeEach(async () => {
  await resetData(testPg());
});

afterAll(async () => {
  await pg?.close();
  pg = null;
});
