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

describe('the website programme', () => {
  it('has the website programme', () => {
    expect(SJ26_SESSIONS).toHaveLength(25);
    expect(SJ26_VENUES).toHaveLength(14);
    expect(SJ26_SESSIONS.filter((s) => s.kind === 'breakout')).toHaveLength(9);
    expect(SJ26_SESSIONS.find((s) => s.id === 'sj26-18-1600-global-investors-gcc-connect-roundtable')).toMatchObject({
      title: 'Global Investors & GCC Connect Roundtable',
      kind: 'roundtable',
      audienceCategories: ['investor'],
    });
    expect(SJ26_SESSIONS.find((s) => s.id === 'sj26-19-0900-forest-trekking-expedition')).toMatchObject({
      isTentative: true,
      timeConfirmed: false,
    });
  });

  it('uses the website times in IST', () => {
    const at = (id: string) => SJ26_SESSIONS.find((s) => s.id === id)!;
    expect([
      ist(at('sj26-17-1330-agritech-food-safety-sector-breakout').startAt),
      ist(at('sj26-17-1330-agritech-food-safety-sector-breakout').endAt),
    ]).toEqual(['17 13:30', '17 17:30']);
    expect([
      ist(at('sj26-18-0930-inauguration-ceremony-awards-function').startAt),
      ist(at('sj26-18-0930-inauguration-ceremony-awards-function').endAt),
    ]).toEqual(['18 09:30', '18 11:25']);
    expect([
      ist(at('sj26-18-2000-networking-dinner').startAt),
      ist(at('sj26-18-2000-networking-dinner').endAt),
    ]).toEqual(['18 20:00', '18 22:00']);
    expect([
      ist(at('sj26-20-1130-early-lunch-scheduled-departures').startAt),
      ist(at('sj26-20-1130-early-lunch-scheduled-departures').endAt),
    ]).toEqual(['20 11:30', '20 12:00']);
  });

  it('every session parses as a draft and points at a listed venue', () => {
    const venueIds = new Set(SJ26_VENUES.map((v) => v.id));
    for (const s of SJ26_SESSIONS) {
      expect(sessionDraftInput.safeParse(s).success).toBe(true);
      expect(venueIds.has(s.venueId ?? '')).toBe(true);
    }
    for (const v of SJ26_VENUES) expect(venueInput.safeParse(v.input).success).toBe(true);
    expect(new Set(SJ26_SESSIONS.map((s) => s.id)).size).toBe(25);
  });

  it('marks Saturday and Sunday tentative, as the website does', () => {
    for (const s of SJ26_SESSIONS) {
      const weekend = s.id.startsWith('sj26-19-') || s.id.startsWith('sj26-20-');
      expect(s.isTentative).toBe(weekend);
    }
  });

  it('venues are added hidden and unconfirmed', () => {
    for (const v of SJ26_VENUES) expect(v.input).toMatchObject({ published: false, isConfirmed: false });
  });
});

describe('importing the programme', () => {
  it('adds only what is missing and never overwrites', async () => {
    const repo = fakeRepo({
      venues: ['mega-audi'],
      drafts: ['sj26-18-1430-pitches-by-selected-tribal-rural-junicorns'],
    });
    const result = await importProgramme(repo);
    expect(result).toEqual({ venuesAdded: 13, draftsAdded: 24, skipped: 2 });
    expect(repo.saveVenue).not.toHaveBeenCalledWith('mega-audi', expect.anything());
    expect(repo.saveSessionDraft).not.toHaveBeenCalledWith(
      'sj26-18-1430-pitches-by-selected-tribal-rural-junicorns',
      expect.anything(),
    );
  });

  it('skips sessions that are already published', async () => {
    const repo = fakeRepo({ sessions: ['sj26-18-0800-registration-networking-over-breakfast'] });
    const result = await importProgramme(repo);
    expect(result.draftsAdded).toBe(24);
    expect(repo.saveSessionDraft).not.toHaveBeenCalledWith(
      'sj26-18-0800-registration-networking-over-breakfast',
      expect.anything(),
    );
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
