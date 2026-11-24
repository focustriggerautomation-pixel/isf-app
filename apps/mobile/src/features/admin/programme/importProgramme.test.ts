import { sessionDraftInput, toIstParts, venueInput } from '@isf/shared';
import { importProgramme, type ProgrammeRepo } from './importProgramme';
import { SJ26_SESSIONS, SJ26_VENUES } from './sj26Programme';

function fakeRepo(existing: { venues?: string[]; drafts?: string[]; sessions?: string[] } = {}) {
  const venues = new Set(existing.venues ?? []);
  const drafts = new Set(existing.drafts ?? []);
  const sessions = new Set(existing.sessions ?? []);
  const repo: ProgrammeRepo & { saveVenue: jest.Mock; saveSessionDraft: jest.Mock } = {
    existingIds: async () => ({ venues: new Set(venues), drafts: new Set(drafts), sessions: new Set(sessions) }),
    saveVenue: jest.fn(async (id: string) => void venues.add(id)),
    saveSessionDraft: jest.fn(async (id: string) => void drafts.add(id)),
  };
  return repo;
}

const ist = (iso: string) => {
  const p = toIstParts(new Date(iso));
  return `${p.day} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
};

describe('the final programme (Modified_Agenda, 24 Nov 2026)', () => {
  it('has every item of the four-day agenda', () => {
    expect(SJ26_SESSIONS).toHaveLength(33);
    expect(SJ26_VENUES).toHaveLength(6);
    expect(SJ26_SESSIONS.filter((s) => s.kind === 'roundtable').map((s) => s.title)).toEqual([
      'Roundtable 1: Life Sciences',
      'Roundtable 2: Agriculture & Food Safety',
      'Roundtable 3: Global Investors and GCC Connects',
      'Roundtable 4: Health Sciences',
      'Roundtable 5: Taking Startup Jathara Forward',
    ]);
    expect(SJ26_SESSIONS.find((s) => s.id === 'sj26-1217-1400-demo-day')?.description).toContain(
      '9. Cross-Disciplinary Innovation Showcase - CSE Classroom 2',
    );
  });

  it('uses the agenda times in IST (dinners "onwards" end at 10:30 PM, owner decision)', () => {
    const at = (id: string) => SJ26_SESSIONS.find((s) => s.id === id)!;
    const span = (id: string) => [ist(at(id).startAt), ist(at(id).endAt)];
    expect(span('sj26-1217-0730-breakfast')).toEqual(['17 07:30', '17 08:30']);
    expect(span('sj26-1217-1400-demo-day')).toEqual(['17 14:00', '17 17:30']);
    expect(span('sj26-1217-2030-cxo-dinner')).toEqual(['17 20:30', '17 22:30']);
    expect(span('sj26-1218-1430-roundtable-3')).toEqual(['18 14:30', '18 15:45']);
    expect(span('sj26-1218-2000-dinner')).toEqual(['18 20:00', '18 22:30']);
    expect(span('sj26-1219-1000-forest-tracking')).toEqual(['19 10:00', '19 16:00']);
    expect(span('sj26-1220-1230-early-lunch')).toEqual(['20 12:30', '20 14:00']);
  });

  it('every session parses as a draft and points at a listed venue or none', () => {
    const venueIds = new Set(SJ26_VENUES.map((v) => v.id));
    for (const s of SJ26_SESSIONS) {
      expect(sessionDraftInput.safeParse(s).success).toBe(true);
      if (s.venueId !== null) expect(venueIds.has(s.venueId)).toBe(true);
    }
    for (const v of SJ26_VENUES) expect(venueInput.safeParse(v.input).success).toBe(true);
    expect(new Set(SJ26_SESSIONS.map((s) => s.id)).size).toBe(33);
  });

  it('is final: every time confirmed, nothing tentative', () => {
    for (const s of SJ26_SESSIONS) expect(s).toMatchObject({ isTentative: false, timeConfirmed: true });
  });

  it('venues are added hidden and unconfirmed', () => {
    for (const v of SJ26_VENUES) expect(v.input).toMatchObject({ published: false, isConfirmed: false });
  });
});

describe('importing the programme', () => {
  it('adds only what is missing and never overwrites', async () => {
    const repo = fakeRepo({ venues: ['giet-mega-audi'], drafts: ['sj26-1218-1430-roundtable-3'] });
    const result = await importProgramme(repo);
    expect(result).toEqual({ venuesAdded: 5, draftsAdded: 32, skipped: 2 });
    expect(repo.saveVenue).not.toHaveBeenCalledWith('giet-mega-audi', expect.anything());
    expect(repo.saveSessionDraft).not.toHaveBeenCalledWith('sj26-1218-1430-roundtable-3', expect.anything());
  });

  it('skips sessions that are already published', async () => {
    const repo = fakeRepo({ sessions: ['sj26-1218-0800-breakfast'] });
    const result = await importProgramme(repo);
    expect(result.draftsAdded).toBe(32);
    expect(repo.saveSessionDraft).not.toHaveBeenCalledWith('sj26-1218-0800-breakfast', expect.anything());
  });

  it('adds venues before the drafts that use them', async () => {
    const order: string[] = [];
    const repo = fakeRepo();
    repo.saveVenue.mockImplementation(async (id: string) => void order.push(`venue:${id}`));
    repo.saveSessionDraft.mockImplementation(async (id: string) => void order.push(`draft:${id}`));
    await importProgramme(repo);
    expect(order.findIndex((x) => x.startsWith('draft:'))).toBeGreaterThan(
      order.lastIndexOf(order.filter((x) => x.startsWith('venue:')).pop()!),
    );
  });

  it('running twice adds nothing the second time', async () => {
    const repo = fakeRepo();
    await importProgramme(repo);
    expect(await importProgramme(repo)).toEqual({ venuesAdded: 0, draftsAdded: 0, skipped: 39 });
  });
});
