/**
 * The ISF Startup Jathara 2026 programme: the organisers' final agenda ("Modified_Agenda", received
 * 24 November 2026), the same sessions and IDs as the live schedule. Titles are the agenda's own words;
 * where the agenda names a place, it is the session's venue. The agenda gives no end time for the three
 * dinners ("onwards"); they end at 10:30 PM in the app (owner decision, 24 Nov 2026).
 * The import only ever adds what is missing, as drafts and hidden venues; a Super Admin publishes it.
 */
import { fromIst, type SessionDraftInput, type SessionKind, type VenueInput } from '@isf/shared';

export interface ProgrammeVenue {
  id: string;
  input: VenueInput;
}

export type ProgrammeSession = SessionDraftInput & { id: string };

const venue = (id: string, name: string): ProgrammeVenue => ({
  id,
  input: {
    name,
    building: null,
    room: null,
    address: null,
    coordinates: null,
    accessibilityNotes: null,
    isConfirmed: false,
    published: false,
  },
});

export const SJ26_VENUES: ProgrammeVenue[] = [
  venue('sj26-basketball-ground', 'Basketball Ground and Playground'),
  venue('sj26-playground', 'Playground'),
  venue('sj26-cse-building', 'CSE Building'),
  venue('sj26-forest', 'Forest'),
  venue('giet-mega-audi', 'Mega Audi'),
  venue('giet-swimming-pool', 'Swimming Pool Area'),
];

type Time = [hour: number, minute: number];

function session(
  id: string,
  day: 17 | 18 | 19 | 20,
  start: Time,
  end: Time,
  kind: SessionKind | null,
  title: string,
  venueId: string | null,
  description = '',
): ProgrammeSession {
  return {
    id,
    title,
    description,
    startAt: fromIst(2026, 12, day, ...start).toISOString(),
    endAt: fromIst(2026, 12, day, ...end).toISOString(),
    timeConfirmed: true,
    venueId,
    track: null,
    isTentative: false,
    kind,
    audienceCategories: [],
  };
}

const DEMO_DAY_DOMAINS = [
  'Domain pitching, 02:30 PM - 05:30 PM:',
  '1. Agritech & Food Safety - CSE Lab 1',
  '2. Defence, Aerospace & Deep Tech - CSE Lab 2',
  '3. Life Sciences & Healthcare - CSE Lab 3',
  '4. Infrastructure - CSE Lab 4',
  '5. Clean Energy & Water Safety - CSE Lab 5',
  '6. AI & Quantum Technology - CSE Lab 6',
  '7. Fintech, Edutech & Tribaltech - CSE Seminar Hall',
  '8. Women Empowerment & Social Inclusion - CSE Classroom 1',
  '9. Cross-Disciplinary Innovation Showcase - CSE Classroom 2',
].join('\n');

export const SJ26_SESSIONS: ProgrammeSession[] = [
  // Thursday 17 December: Inauguration, Startup Exhibition, 3rd Cohort Demo Day & Awards.
  session('sj26-1217-0730-breakfast', 17, [7, 30], [8, 30], null, 'Breakfast', null),
  session(
    'sj26-1217-0830-stall-arrangement',
    17,
    [8, 30],
    [11, 0],
    null,
    'Stall Arrangement',
    'sj26-basketball-ground',
  ),
  session(
    'sj26-1217-1100-arrival',
    17,
    [11, 0],
    [11, 30],
    'ceremony',
    'Arrival of Sadguru Sri Madhusudan Sai Garu',
    null,
  ),
  session(
    'sj26-1217-1130-address',
    17,
    [11, 30],
    [12, 0],
    'ceremony',
    'Motivational Address by Sadguru Sri Madhusudan Sai Garu',
    'sj26-playground',
  ),
  session(
    'sj26-1217-1200-stalls-inauguration',
    17,
    [12, 0],
    [13, 0],
    'ceremony',
    'Inauguration of Startup Exhibition Stalls',
    'sj26-basketball-ground',
    'By Sadguru Sri Madhusudan Sai Garu and other dignitaries.',
  ),
  session('sj26-1217-1300-lunch', 17, [13, 0], [14, 0], null, 'Lunch Break', null),
  session(
    'sj26-1217-1400-demo-day',
    17,
    [14, 0],
    [17, 30],
    'pitch',
    '3rd Cohort Demo Day - Startup Pitching and Evaluation',
    'sj26-cse-building',
    DEMO_DAY_DOMAINS,
  ),
  session('sj26-1217-1600-coffee', 17, [16, 0], [16, 30], 'networking', 'Araku Coffee Networking Break', null),
  session('sj26-1217-1630-cultural', 17, [16, 30], [17, 30], 'cultural', 'Cultural Programme', 'giet-mega-audi'),
  session(
    'sj26-1217-1800-inaugural-ceremony',
    17,
    [18, 0],
    [20, 0],
    'ceremony',
    'Inaugural Ceremony and Award Distribution',
    'giet-mega-audi',
    'ISF Annual Awards and Junicorn Awards.',
  ),
  session(
    'sj26-1217-2030-cxo-dinner',
    17,
    [20, 30],
    [22, 30],
    null,
    'CXO Dinner',
    'giet-swimming-pool',
    'From 08:30 PM onwards.',
  ),
  // Friday 18 December: Pitches and Roundtables (Mega Auditorium).
  session('sj26-1218-0800-breakfast', 18, [8, 0], [9, 0], 'networking', 'Networking Breakfast', 'giet-swimming-pool'),
  session('sj26-1218-0900-pitches', 18, [9, 0], [10, 30], 'pitch', 'Selected Startup Pitches', 'giet-mega-audi'),
  session('sj26-1218-1030-coffee', 18, [10, 30], [10, 45], 'networking', 'Araku Coffee Networking Break', null),
  session(
    'sj26-1218-1045-roundtable-1',
    18,
    [10, 45],
    [12, 0],
    'roundtable',
    'Roundtable 1: Life Sciences',
    'giet-mega-audi',
  ),
  session(
    'sj26-1218-1200-roundtable-2',
    18,
    [12, 0],
    [13, 15],
    'roundtable',
    'Roundtable 2: Agriculture & Food Safety',
    'giet-mega-audi',
  ),
  session('sj26-1218-1315-lunch', 18, [13, 15], [14, 30], null, 'Lunch Break', 'giet-swimming-pool'),
  session(
    'sj26-1218-1430-roundtable-3',
    18,
    [14, 30],
    [15, 45],
    'roundtable',
    'Roundtable 3: Global Investors and GCC Connects',
    'giet-mega-audi',
  ),
  session(
    'sj26-1218-1545-roundtable-4',
    18,
    [15, 45],
    [17, 0],
    'roundtable',
    'Roundtable 4: Health Sciences',
    'giet-mega-audi',
  ),
  session('sj26-1218-1700-coffee', 18, [17, 0], [17, 30], 'networking', 'Araku Coffee Networking Break', null),
  session(
    'sj26-1218-1730-roundtable-5',
    18,
    [17, 30],
    [18, 30],
    'roundtable',
    'Roundtable 5: Taking Startup Jathara Forward',
    'giet-mega-audi',
  ),
  session('sj26-1218-1830-vote-of-thanks', 18, [18, 30], [18, 45], 'ceremony', 'Vote of Thanks', 'giet-mega-audi'),
  session(
    'sj26-1218-2000-dinner',
    18,
    [20, 0],
    [22, 30],
    null,
    'Dinner',
    'giet-swimming-pool',
    'From 08:00 PM onwards.',
  ),
  // Saturday 19 December: Nature, Networking & Forest Tracking.
  session('sj26-1219-0800-breakfast', 19, [8, 0], [9, 0], 'networking', 'Networking Breakfast', 'giet-swimming-pool'),
  session(
    'sj26-1219-0900-briefing',
    19,
    [9, 0],
    [9, 30],
    'excursion',
    "Briefing: Dos and Don'ts of Forest Tracking",
    null,
  ),
  session(
    'sj26-1219-0930-departure',
    19,
    [9, 30],
    [10, 0],
    'excursion',
    'Preparation and Departure for Forest Tracking',
    null,
  ),
  session(
    'sj26-1219-1000-forest-tracking',
    19,
    [10, 0],
    [16, 0],
    'excursion',
    'Forest Tracking Experience',
    'sj26-forest',
  ),
  session('sj26-1219-1400-lunch', 19, [14, 0], [15, 0], null, 'Lunch', 'sj26-forest'),
  session('sj26-1219-1730-coffee', 19, [17, 30], [18, 0], 'networking', 'Araku Coffee Networking Break', 'sj26-forest'),
  session('sj26-1219-1830-return', 19, [18, 30], [19, 0], 'excursion', 'Return to GIET University', null),
  session(
    'sj26-1219-2000-dinner',
    19,
    [20, 0],
    [22, 30],
    null,
    'Dinner',
    'giet-swimming-pool',
    'From 08:00 PM onwards.',
  ),
  // Sunday 20 December: Strengthening the Rural & Tribal Startup Ecosystem.
  session('sj26-1220-0800-breakfast', 20, [8, 0], [9, 0], null, 'Breakfast', 'giet-swimming-pool'),
  session('sj26-1220-1230-early-lunch', 20, [12, 30], [14, 0], null, 'Early Lunch', 'giet-swimming-pool'),
];
