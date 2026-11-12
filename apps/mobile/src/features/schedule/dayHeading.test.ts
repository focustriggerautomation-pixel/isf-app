import { dayHeading } from './dayHeading';
import type { SessionModel } from './models';

const s = (over: Partial<SessionModel>): SessionModel => ({
  id: Math.random().toString(36).slice(2),
  title: 't',
  description: '',
  startAt: '2026-12-18T04:00:00.000Z',
  endAt: '2026-12-18T05:00:00.000Z',
  timeConfirmed: true,
  venueId: null,
  venueName: 'Mega Audi',
  track: null,
  isTentative: false,
  version: 1,
  updatedAt: null,
  kind: null,
  audienceCategories: [],
  speakers: [],
  ...over,
});

describe('dayHeading (a day theme from what is published, never invented)', () => {
  it('names the day by its most common kinds of session (ties in a fixed kind order)', () => {
    const h = dayHeading([
      s({ kind: 'pitch' }),
      s({ kind: 'pitch' }),
      s({ kind: 'roundtable' }),
      s({ kind: 'ceremony' }),
      s({ kind: 'networking' }),
    ]);
    expect(h.title).toBe('Pitches, Ceremony & Roundtable');
  });

  it('counts the sessions and names the venue most of them use', () => {
    const h = dayHeading([s({}), s({}), s({ venueName: 'Lawns' })]);
    expect(h.subtitle).toBe('3 sessions, most in the Mega Audi');
    expect(h.title).toBeNull();
  });

  it('says plainly when the day is still a draft', () => {
    expect(dayHeading([s({ isTentative: true })]).subtitle).toBe('Draft programme · times to be confirmed');
    expect(dayHeading([s({ timeConfirmed: false })]).subtitle).toBe('Draft programme · times to be confirmed');
  });

  it('handles an empty day', () => {
    expect(dayHeading([])).toEqual({ title: null, subtitle: 'Nothing published for this day yet' });
  });
});
