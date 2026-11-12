/** The postgres.js json/jsonb override and its use in every client (phase 3 review, section 3a). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { postgresTypes } from '../src/edge/postgres';

describe('postgresTypes', () => {
  const t = postgresTypes.jsonText;

  it('covers json and jsonb', () => {
    expect(t.to).toBe(3802);
    expect([...t.from].sort()).toEqual([114, 3802]);
  });

  it('sends already-encoded JSON as is and encodes everything else once', () => {
    expect(t.serialize('{"en":"x"}')).toBe('{"en":"x"}');
    expect(t.serialize({ en: 'x' })).toBe('{"en":"x"}');
    expect(t.serialize([1, 2])).toBe('[1,2]');
    expect(t.serialize(null)).toBe('null');
    expect(t.parse('{"a":1}')).toEqual({ a: 1 });
  });

  it('is passed to every postgres.js client', () => {
    const root = join(__dirname, '../..');
    for (const file of [
      'supabase/functions/api/index.ts',
      'supabase/functions/import-api/index.ts',
      'supabase/functions/push/index.ts',
      'scripts/seed.ts',
    ]) {
      const src = readFileSync(join(root, file), 'utf8');
      const clients = src.match(/= postgres\([\s\S]*?\);/g) ?? [];
      expect(clients.length, file).toBeGreaterThan(0);
      for (const c of clients) expect(c, file).toContain('types: postgresTypes');
    }
  });
});
