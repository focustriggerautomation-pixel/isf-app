import { scheduleRepository } from './repository';

// A Super Admin may read draft and withdrawn speakers (RLS), so the schedule query itself must
// keep only published ones: the attendee Schedule never shows an unpublished speaker to anyone.
const mockCalls: { eq: [string, unknown][]; select: string[] } = { eq: [], select: [] };
const mockQuery = {
  select(cols: string) {
    mockCalls.select.push(cols);
    return mockQuery;
  },
  eq(col: string, value: unknown) {
    mockCalls.eq.push([col, value]);
    return mockQuery;
  },
  order: async () => ({ data: [], error: null }),
};
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: () => mockQuery,
    auth: { getSession: async () => ({ data: { session: null } }) },
  }),
  unwrap: (r: { data: unknown }) => r.data,
  unwrapRows: (r: { data: unknown }) => r.data,
  watchTable: (_tables: unknown, load: () => Promise<unknown>, onNext: (v: unknown) => void) => {
    void load().then(onNext);
    return () => {};
  },
}));

describe('schedule repository', () => {
  it('embeds only published speakers, for every role', async () => {
    await new Promise<void>((done) => {
      scheduleRepository.subscribeSessions(() => done(), done as () => void);
    });
    expect(mockCalls.select[0]).toContain('session_speakers(');
    expect(mockCalls.eq).toContainEqual(['publication_status', 'published']);
    expect(mockCalls.eq).toContainEqual(['session_speakers.speakers.publication_status', 'published']);
  });
});
