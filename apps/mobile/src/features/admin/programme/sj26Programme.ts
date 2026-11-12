/**
 * The ISF Startup Jathara 2026 programme as published on https://www.startupjathara.com/programme
 * (read 10 November 2026; owner decision D2). Titles and descriptions are the website's own words.
 * It is only ever added as drafts and hidden venues; a Super Admin reviews and publishes it.
 * IDs (sj26-<day>-<HHMM>-<title>) match the sessions and venues already imported on the development
 * project from the same page, so the import skips those instead of adding them a second time.
 *
 * Open owner questions (spec section 6): Saturday's trek has no times on the website (Q1, drafted
 * 08:00–15:00, time not confirmed); sessions recommended for investors (Q2, three proposed).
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
  venue('admin-audi', 'Admin Audi'),
  venue('mba-audi', 'MBA Audi'),
  venue('biotech-audi', 'BioTech Audi'),
  venue('admin-conference-hall', 'Admin Conference Hall'),
  venue('acic-conference-hall', 'ACIC Conference Hall'),
  venue('cse-seminar-hall', 'CSE Seminar Hall'),
  venue('ipfc-conference-audi', 'IPFC Conference Audi'),
  venue('mechanical-audi', 'Mechanical Audi'),
  venue('cse-lab-3', 'CSE Lab 3, CSE Block'),
  venue('swimming-pool-area', 'Swimming Pool Area, GIET Campus'),
  venue('central-exhibition-arena', 'Central Exhibition Arena'),
  venue('mega-audi', 'Mega Audi'),
  venue('university-lawns-open-stage', 'University Lawns & Open Stage'),
  venue('dandakaranya-forest', 'Dandakaranya Forest @ GIET University'),
];

type Time = [hour: number, minute: number];

function session(
  id: string,
  day: 17 | 18 | 19 | 20,
  start: Time,
  end: Time,
  kind: SessionKind,
  title: string,
  venueId: string,
  description: string,
  over: Partial<ProgrammeSession> = {},
): ProgrammeSession {
  // The website marks Saturday and Sunday "DRAFT".
  const tentative = day >= 19;
  return {
    id,
    title,
    description,
    startAt: fromIst(2026, 12, day, ...start).toISOString(),
    endAt: fromIst(2026, 12, day, ...end).toISOString(),
    timeConfirmed: true,
    venueId,
    track: null,
    isTentative: tentative,
    kind,
    audienceCategories: [],
    ...over,
  };
}

const CEREMONY_PROTOCOL = [
  'Minute-by-minute ceremony protocol (09:30 – 11:25 AM):',
  '09:30 - 09:35 Inviting the Guests to the Dias',
  '09:35 - 09:40 Lighting of the Lamp and Saraswati Vandana, National Song',
  '09:40 - 09:50 Welcoming Address by NVJ Rao, Registrar, GIET University',
  '09:50 - 10:00 Welcoming Address by Dr. J. A. Chowdary, Founder & Chairman, International Startup Foundation',
  '10:00 - 10:10 Address by Chandra Dhwaj Panda, Vice-President, GIET University',
  '10:10 - 10:20 Address by Guest of Honor 1',
  '10:20 - 10:30 Address by Guest of Honor 2',
  '10:30 - 10:40 Address by Guest of Honor 3',
  '10:40 - 10:55 Chief Guest Keynote Address by Sadguru Sri Madhusudan Sai',
  '10:55 - 11:00 Feedback Session with Participants from startup, MSME and Student Communities',
  '11:00 - 11:10 Felicitation of Chief Guest Sadguru Sri Madhusudan Sai and Guests of Honour',
  '11:10 - 11:20 ISF Award winners and Startup-Jathara competition winners & runners-up',
  '11:20 - 11:25 National Anthem',
].join('\n');

const BREAKOUT: [Time, Time] = [
  [13, 30],
  [17, 30],
];
const INVESTOR = { audienceCategories: ['investor' as const] };

export const SJ26_SESSIONS: ProgrammeSession[] = [
  // Thursday 17 December: pre-summit sectoral breakouts and domain pitching, in parallel.
  session(
    'sj26-17-1330-agritech-food-safety-sector-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Agritech & Food Safety Sector Breakout',
    'admin-audi',
    'Sector-specific startup pitches, technology demonstrations, and jury evaluations for sustainable agriculture and food safety innovations.',
  ),
  session(
    'sj26-17-1330-defence-aerospace-deep-tech-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Defence/Aerospace & Deep Tech Breakout',
    'mba-audi',
    'Deep-tech presentations, aerospace engineering prototypes, security systems, and high-impact hardware innovations.',
  ),
  session(
    'sj26-17-1330-life-sciences-healthcare-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Life Sciences & Healthcare Breakout',
    'biotech-audi',
    'Biomedical devices, rural point-of-care diagnostics, digital health solutions, and biotechnology startup evaluations.',
  ),
  session(
    'sj26-17-1330-infrastructure-sector-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Infrastructure Sector Breakout',
    'admin-conference-hall',
    'Innovations in rural connectivity, sustainable construction materials, smart logistics, and civic infrastructure.',
  ),
  session(
    'sj26-17-1330-clean-energy-water-safety-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Clean Energy & Water Safety Breakout',
    'acic-conference-hall',
    'Decentralized solar, water purification systems, bio-energy, and environmental technologies for rural communities.',
  ),
  session(
    'sj26-17-1330-ai-quantum-technology-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'AI & Quantum Technology Breakout',
    'cse-seminar-hall',
    'Applied artificial intelligence, vernacular NLP models, edge computing, and quantum computational research applications.',
  ),
  session(
    'sj26-17-1330-fintech-edutech-tribaltech-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Fintech, Edutech & Tribaltech Breakout',
    'ipfc-conference-audi',
    'Financial access tools for rural Bharat, localized digital education, and indigenous tribal product commercialization.',
  ),
  session(
    'sj26-17-1330-women-empowerment-social-inclusion-breakout',
    17,
    ...BREAKOUT,
    'breakout',
    'Women Empowerment & Social Inclusion Breakout',
    'mechanical-audi',
    'Women-led enterprises, self-help group digitisation, social impact ventures, and inclusive grassroots business models.',
  ),
  session(
    'sj26-17-1330-cross-disciplinary-innovation-showcase',
    17,
    ...BREAKOUT,
    'breakout',
    'Cross-Disciplinary Innovation Showcase',
    'cse-lab-3',
    'Open prototyping laboratory, live software demonstrations, and interdisciplinary innovation jury rounds.',
  ),

  // Friday 18 December: main summit day.
  session(
    'sj26-18-0800-registration-networking-over-breakfast',
    18,
    [8, 0],
    [9, 0],
    'networking',
    'Registration & Networking over Breakfast',
    'swimming-pool-area',
    'Badge collection, delegate registration, and informal morning networking over breakfast by the campus pool.',
  ),
  session(
    'sj26-18-0900-exhibition-inauguration-by-chief-guest',
    18,
    [9, 0],
    [9, 30],
    'ceremony',
    'Exhibition Inauguration by Chief Guest',
    'central-exhibition-arena',
    'Exhibition inauguration by Chief Guest Sadguru Sri Madhusudan Sai garu, opening the startup showcases and technology pavilions.',
  ),
  session(
    'sj26-18-0930-inauguration-ceremony-awards-function',
    18,
    [9, 30],
    [11, 25],
    'ceremony',
    'Inauguration Ceremony & Awards Function',
    'mega-audi',
    `Formal summit ceremonial opening with dignitary addresses, participant feedback sessions, felicitation, and honoring of ISF Award winners and Startup-Jathara competition winners & runners-up.\n\n${CEREMONY_PROTOCOL}`,
  ),
  session(
    'sj26-18-1100-araku-coffee-networking-break',
    18,
    [11, 0],
    [11, 30],
    'networking',
    'Araku Coffee Networking Break',
    'swimming-pool-area',
    'Specialty tribal Araku Valley organic coffee break and peer-to-peer networking.',
  ),
  session(
    'sj26-18-1130-healthcare-life-sciences-roundtable',
    18,
    [11, 30],
    [13, 0],
    'roundtable',
    'Healthcare & Life Sciences Roundtable',
    'mega-audi',
    'Strategic sector discussion moderated by Dr. Renu (CEO, IIT Hyderabad Healthcare Hub) and Dr. Markandeyulu (CEO, Whale Tank, Genome Valley, Hyderabad).',
  ),
  session(
    'sj26-18-1300-agri-food-roundtable',
    18,
    [13, 0],
    [14, 0],
    'roundtable',
    'Agri & Food Roundtable',
    'mega-audi',
    'In-depth sectoral roundtable focusing on agricultural innovation, supply chain integration, and farm-tech, moderated by Dr. Mahesh.',
  ),
  session(
    'sj26-18-1400-networking-lunch-break',
    18,
    [14, 0],
    [14, 30],
    'networking',
    'Networking Lunch Break',
    'swimming-pool-area',
    'Curated regional lunch buffet for delegates, founders, speakers, and investors.',
  ),
  session(
    'sj26-18-1430-pitches-by-selected-tribal-rural-junicorns',
    18,
    [14, 30],
    [15, 30],
    'pitch',
    'Pitches by Selected Tribal & Rural Junicorns',
    'mega-audi',
    'Competitive venture pitches presented by high-potential tribal and rural innovators before angel networks and venture capital juries, moderated by PSR.',
    INVESTOR,
  ),
  session(
    'sj26-18-1530-araku-coffee-networking-break',
    18,
    [15, 30],
    [16, 0],
    'networking',
    'Araku Coffee Networking Break',
    'swimming-pool-area',
    'Afternoon refreshments and investor-founder breakout conversations.',
  ),
  session(
    'sj26-18-1600-global-investors-gcc-connect-roundtable',
    18,
    [16, 0],
    [17, 0],
    'roundtable',
    'Global Investors & GCC Connect Roundtable',
    'mega-audi',
    'Executive capital roundtable connecting Global Capability Centers (GCCs), international delegates, and venture funds, moderated by Mr. Vikrant (Managing Partner, Succeed Indovation Fund).',
    INVESTOR,
  ),
  session(
    'sj26-18-1800-cultural-programme',
    18,
    [18, 0],
    [20, 0],
    'cultural',
    'Cultural Programme',
    'university-lawns-open-stage',
    'Traditional Odisha folk dance performances, tribal music, and regional heritage celebrations.',
  ),
  session(
    'sj26-18-2000-networking-dinner',
    18,
    [20, 0],
    [22, 0],
    'networking',
    'Networking Dinner',
    'swimming-pool-area',
    'Official summit gala dinner and networking under the stars for all registered attendees and dignitaries.',
  ),

  // Saturday 19 December (website: DRAFT). No times published yet (Q1).
  session(
    'sj26-19-0900-forest-trekking-expedition',
    19,
    [8, 0],
    [15, 0],
    'excursion',
    'Forest Trekking Expedition',
    'dandakaranya-forest',
    'Guided nature expedition through the historic and ecologically rich Dandakaranya terrain. Designed for founders, mentors, and investors to build informal bonds while engaging with indigenous biodiversity and rural landscapes.',
    { timeConfirmed: false },
  ),

  // Sunday 20 December (website: DRAFT): strengthening the ecosystem, then departures.
  session(
    'sj26-20-0800-breakfast-morning-connect',
    20,
    [8, 0],
    [9, 0],
    'networking',
    'Breakfast & Morning Connect',
    'swimming-pool-area',
    'Morning breakfast and bilateral discussions between startups and mentors by the swimming pool.',
  ),
  session(
    'sj26-20-0900-roundtable-how-to-strengthen-the-rural-tribal-startup-ecosystem',
    20,
    [9, 0],
    [11, 0],
    'roundtable',
    'Roundtable: How to Strengthen the Rural & Tribal Startup Ecosystem',
    'admin-conference-hall',
    'Strategic synthesis session formulating policy frameworks, venture capital access pathways, and sustainable incubation models for rural India, chaired by Dr. J. A. Chowdary.',
    INVESTOR,
  ),
  session(
    'sj26-20-1130-early-lunch-scheduled-departures',
    20,
    [11, 30],
    [12, 0],
    'networking',
    'Early Lunch & Scheduled Departures',
    'swimming-pool-area',
    'Early lunch facilitation before delegates leave for their respective destinations and transit hubs.',
  ),
];
