import { FUNCTION_NAMES } from '@isf/shared';
import { callFunction, getSupabase } from '@/lib/supabase';
import { contentRepository } from './contentRepository';

const mockUpsert = jest.fn(async (..._args: unknown[]) => ({ data: null, error: null }));
const mockIds: Record<string, { id: string }[]> = {};
const mockFrom = jest.fn((table: string) => ({
  upsert: mockUpsert,
  select: async () => ({ data: mockIds[table] ?? [], error: null }),
}));
jest.mock('@/lib/supabase', () => ({
  callFunction: jest.fn(async () => ({ id: 'x', version: 1 })),
  getSupabase: jest.fn(() => ({ from: mockFrom })),
  unwrap: (r: { data: unknown }) => r.data,
  unwrapRows: (r: { data: unknown }) => r.data,
  watchTable: jest.fn(),
}));

const call = callFunction as jest.Mock;

const draft = {
  title: 'Pitches by Selected Tribal & Rural Junicorns',
  description: '',
  startAt: '2026-12-18T09:00:00.000Z',
  endAt: '2026-12-18T10:00:00.000Z',
  timeConfirmed: true,
  venueId: 'mega-audi',
  track: null,
  isTentative: false,
};

beforeEach(() => jest.clearAllMocks());

describe('content repository: kind, audience and speakers', () => {
  it('saves kind and audience with a session draft', async () => {
    await contentRepository.saveSessionDraft(
      'sj26-fri-1430',
      { ...draft, kind: 'pitch', audienceCategories: ['investor'] },
      'admin-1',
    );
    expect(getSupabase).toHaveBeenCalled();
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sj26-fri-1430', kind: 'pitch', audience_categories: ['investor'] }),
    );
  });

  it('saves a speaker through the api', async () => {
    const speaker = {
      id: 'renu-john',
      name: 'Dr Renu John',
      title: null,
      organisation: null,
      bio: '',
      userId: null,
      published: false,
    };
    await contentRepository.saveSpeaker(speaker);
    expect(call).toHaveBeenCalledWith(FUNCTION_NAMES.saveSpeaker, { speaker });
  });

  it('withdraws a speaker with a reason through the api', async () => {
    await contentRepository.withdrawSpeaker('renu-john', 'Travel cancelled');
    expect(call).toHaveBeenCalledWith(FUNCTION_NAMES.withdrawSpeaker, {
      speakerId: 'renu-john',
      reason: 'Travel cancelled',
    });
  });

  it('sets a session speaker list through the api', async () => {
    const speakers = [{ speakerId: 'renu-john', role: 'moderator' as const, sortOrder: 0 }];
    await contentRepository.setSessionSpeakers('sj26-fri-1130', speakers);
    expect(call).toHaveBeenCalledWith(FUNCTION_NAMES.setSessionSpeakers, { sessionId: 'sj26-fri-1130', speakers });
  });
});

describe('content repository: programme import safety', () => {
  it('creates a draft only when none exists (never overwrites)', async () => {
    await contentRepository.createSessionDraft(
      'sj26-fri-1430',
      { ...draft, kind: 'pitch', audienceCategories: [] },
      'admin-1',
    );
    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ id: 'sj26-fri-1430', kind: 'pitch' }), {
      onConflict: 'id',
      ignoreDuplicates: true,
    });
  });

  it('reads existing venue, draft and session ids from the server', async () => {
    mockIds.venues = [{ id: 'mega-audi' }];
    mockIds.session_drafts = [{ id: 'sj26-fri-1430' }];
    mockIds.sessions = [{ id: 'sj26-fri-1130' }];
    const ids = await contentRepository.existingProgrammeIds();
    expect(mockFrom).toHaveBeenCalledWith('venues');
    expect(mockFrom).toHaveBeenCalledWith('session_drafts');
    expect(mockFrom).toHaveBeenCalledWith('sessions');
    expect([...ids.venues]).toEqual(['mega-audi']);
    expect([...ids.drafts]).toEqual(['sj26-fri-1430']);
    expect([...ids.sessions]).toEqual(['sj26-fri-1130']);
  });
});
