import { mapSession } from './sessionMapping';

const base = {
  id: 'sj26-fri-1130',
  title: 'Healthcare & Life Sciences Roundtable',
  description: '',
  start_at: '2026-12-18T06:00:00Z',
  end_at: '2026-12-18T07:30:00Z',
  time_confirmed: true,
  venue_id: 'mega-audi',
  venue_name: 'Mega Audi',
  track: null,
  is_tentative: false,
  version: 2,
  updated_at: '2026-11-10T10:00:00Z',
};

describe('session mapping', () => {
  it('a row from before speakers existed maps to no speakers, no kind and no audience', () => {
    const s = mapSession(base, null);
    expect(s).toMatchObject({ id: 'sj26-fri-1130', kind: null, audienceCategories: [], speakers: [] });
  });

  it('keeps a known kind and known audiences, drops unknown ones', () => {
    const s = mapSession({ ...base, kind: 'roundtable', audience_categories: ['investor', 'nonsense'] }, null);
    expect(s.kind).toBe('roundtable');
    expect(s.audienceCategories).toEqual(['investor']);
    expect(mapSession({ ...base, kind: 'party' }, null).kind).toBeNull();
  });

  it('orders speakers and marks the signed-in speaker', () => {
    const s = mapSession(
      {
        ...base,
        session_speakers: [
          { role: 'panelist', sort_order: 1, speakers: { id: 'reddanna', name: 'Reddanna Pallu', user_id: null } },
          {
            role: 'moderator',
            sort_order: 0,
            speakers: {
              id: 'renu-john',
              name: 'Dr Renu John',
              title: 'Professor',
              organisation: 'IIT Hyderabad',
              user_id: 'me-1',
            },
          },
        ],
      },
      'me-1',
    );
    expect(s.speakers).toEqual([
      {
        id: 'renu-john',
        name: 'Dr Renu John',
        title: 'Professor',
        organisation: 'IIT Hyderabad',
        role: 'moderator',
        isMe: true,
      },
      { id: 'reddanna', name: 'Reddanna Pallu', title: null, organisation: null, role: 'panelist', isMe: false },
    ]);
  });

  it('skips links whose speaker row is hidden', () => {
    const s = mapSession({ ...base, session_speakers: [{ role: 'panelist', sort_order: 0, speakers: null }] }, null);
    expect(s.speakers).toEqual([]);
  });

  it('nobody is "me" when signed out', () => {
    const s = mapSession(
      {
        ...base,
        session_speakers: [{ role: 'speaker', sort_order: 0, speakers: { id: 'a', name: 'A Person', user_id: 'x' } }],
      },
      null,
    );
    expect(s.speakers[0]?.isMe).toBe(false);
  });
});
