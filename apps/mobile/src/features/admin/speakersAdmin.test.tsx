import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ContentScreen } from './components/ContentScreen';
import { SessionFormScreen } from './components/ContentForms';
import { SessionSpeakersScreen } from './components/SessionSpeakersScreen';
import { SpeakerFormScreen } from './components/SpeakerForm';
import { contentRepository } from './contentRepository';
import type { AdminSessionModel, AdminSpeakerModel, SessionSpeakerLinkModel } from './models';

let mockParams: Record<string, string> = {};
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/features/auth', () => ({
  useSession: () => ({ uid: 'admin-1', role: 'super_admin', caps: [], scope: {} }),
}));
jest.mock('@/features/schedule', () => ({
  useEventInfo: () => ({ status: 'ready', data: { name: 'ISF Startup Jathara 2026' } }),
}));

const ready = <T,>(data: T) => ({ status: 'ready' as const, data, fromCache: false });
let mockSpeakers: AdminSpeakerModel[] = [];
let mockLinks: SessionSpeakerLinkModel[] = [];
const published: AdminSessionModel = {
  id: 'sj26-18-1130-healthcare-life-sciences-roundtable',
  title: 'Healthcare & Life Sciences Roundtable',
  description: '',
  startAt: '2026-12-18T06:00:00.000Z',
  endAt: '2026-12-18T07:30:00.000Z',
  timeConfirmed: true,
  venueId: null,
  venueName: null,
  track: null,
  isTentative: false,
  publicationStatus: 'published',
  version: 1,
  kind: 'roundtable',
  audienceCategories: [],
};
jest.mock('./hooks/useContent', () => ({
  useAdminSessions: () => ready([published]),
  useSessionDrafts: () => ready([]),
  useAdminVenues: () => ready([]),
  useAdminAnnouncements: () => ready([]),
  useAnnouncementDrafts: () => ready([]),
  useAdminFaqs: () => ready([]),
  useAdminHelpdeskItems: () => ready([]),
  useAdminSpeakers: () => ready(mockSpeakers),
  useSessionSpeakerLinks: () => ready(mockLinks),
}));
jest.mock('./contentRepository', () => ({
  contentRepository: {
    newId: () => 'new-draft',
    saveSessionDraft: jest.fn(async () => {}),
    publishSession: jest.fn(async () => {}),
    saveSpeaker: jest.fn(async () => {}),
    withdrawSpeaker: jest.fn(async () => {}),
    setSessionSpeakers: jest.fn(async () => {}),
    saveVenue: jest.fn(async () => {}),
    createSessionDraft: jest.fn(async () => {}),
    existingProgrammeIds: jest.fn(async () => ({
      venues: new Set<string>(),
      drafts: new Set<string>(),
      sessions: new Set(['sj26-18-1130-healthcare-life-sciences-roundtable']),
    })),
  },
}));
jest.mock('@/components/ui', () => ({
  ...jest.requireActual('@/components/ui'),
  confirmAction: jest.fn(async () => true),
}));

const repo = contentRepository as jest.Mocked<typeof contentRepository>;
const speaker = (over: Partial<AdminSpeakerModel>): AdminSpeakerModel => ({
  id: 'renu-john',
  name: 'Dr Renu John',
  title: null,
  organisation: null,
  bio: '',
  userId: null,
  publicationStatus: 'published',
  version: 1,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockSpeakers = [];
  mockLinks = [];
});

describe('session form: kind and audience', () => {
  it('saves the chosen kind and audience with the draft', async () => {
    await render(<SessionFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Pitches by Selected Tribal & Rural Junicorns');
    await fireEvent.press(screen.getByLabelText('Pitches'));
    await fireEvent.press(screen.getByLabelText('Investor'));
    await fireEvent.press(screen.getByText('Save draft'));
    await waitFor(() =>
      expect(repo.saveSessionDraft).toHaveBeenCalledWith(
        'new-draft',
        expect.objectContaining({ kind: 'pitch', audienceCategories: ['investor'] }),
        'admin-1',
      ),
    );
  });
});

describe('speakers admin', () => {
  it('shows an empty Speakers section with a way to add one', async () => {
    await render(<ContentScreen />);
    await fireEvent.press(screen.getByLabelText('Speakers'));
    expect(screen.getByText('No speakers yet')).toBeTruthy();
    expect(screen.getByText('New speaker')).toBeTruthy();
  });

  it('saves a new speaker as a draft by default', async () => {
    await render(<SpeakerFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Dr Renu John');
    await fireEvent.changeText(screen.getByLabelText('Organisation (optional)'), 'IIT Hyderabad');
    await fireEvent.press(screen.getByText('Save speaker'));
    await waitFor(() =>
      expect(repo.saveSpeaker).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Dr Renu John', organisation: 'IIT Hyderabad', published: false }),
      ),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('saves a session speaker list in the order chosen', async () => {
    mockParams = { id: 'sj26-18-1130-healthcare-life-sciences-roundtable' };
    mockSpeakers = [speaker({}), speaker({ id: 'vikrant', name: 'Vikrant Varshney' })];
    await render(<SessionSpeakersScreen />);
    await fireEvent.press(screen.getByLabelText('Vikrant Varshney: Moderator'));
    await fireEvent.press(screen.getByLabelText('Dr Renu John: Panellist'));
    await fireEvent.press(screen.getByText('Save speakers'));
    await waitFor(() =>
      expect(repo.setSessionSpeakers).toHaveBeenCalledWith('sj26-18-1130-healthcare-life-sciences-roundtable', [
        { speakerId: 'vikrant', role: 'moderator', sortOrder: 0 },
        { speakerId: 'renu-john', role: 'panelist', sortOrder: 1 },
      ]),
    );
  });

  it('starts from the session’s current speakers', async () => {
    mockParams = { id: 'sj26-18-1130-healthcare-life-sciences-roundtable' };
    mockSpeakers = [speaker({})];
    mockLinks = [
      {
        sessionId: 'sj26-18-1130-healthcare-life-sciences-roundtable',
        speakerId: 'renu-john',
        role: 'moderator',
        sortOrder: 0,
      },
    ];
    await render(<SessionSpeakersScreen />);
    await fireEvent.press(screen.getByText('Save speakers'));
    await waitFor(() =>
      expect(repo.setSessionSpeakers).toHaveBeenCalledWith('sj26-18-1130-healthcare-life-sciences-roundtable', [
        { speakerId: 'renu-john', role: 'moderator', sortOrder: 0 },
      ]),
    );
  });
});

describe('website programme import', () => {
  it('adds the website programme as hidden venues and drafts after confirming', async () => {
    await render(<ContentScreen />);
    await fireEvent.press(screen.getByText('Add website programme as drafts'));
    await waitFor(() => expect(repo.createSessionDraft).toHaveBeenCalledTimes(24));
    expect(repo.saveVenue).toHaveBeenCalledTimes(14);
    expect(repo.saveVenue).toHaveBeenCalledWith('mega-audi', expect.objectContaining({ published: false }));
    expect(repo.createSessionDraft).toHaveBeenCalledWith(
      'sj26-18-1600-global-investors-gcc-connect-roundtable',
      expect.objectContaining({ title: 'Global Investors & GCC Connect Roundtable' }),
      'admin-1',
    );
    expect(repo.saveSessionDraft).not.toHaveBeenCalled();
    expect(repo.publishSession).not.toHaveBeenCalled();
    expect(screen.getByText(/Added 24 drafts and 14 venues. 1 already existed/)).toBeTruthy();
  });

  it('skips a session that is already published', async () => {
    await render(<ContentScreen />);
    await fireEvent.press(screen.getByText('Add website programme as drafts'));
    await waitFor(() => expect(screen.getByText(/already existed/)).toBeTruthy());
    expect(repo.createSessionDraft).not.toHaveBeenCalledWith(
      'sj26-18-1130-healthcare-life-sciences-roundtable',
      expect.anything(),
      expect.anything(),
    );
  });

  it('checks the server at the moment it runs, not the lists on screen', async () => {
    // The screen's lists (mocked hooks) still show no venues or drafts, as they do for up to a minute
    // after a first import; the server already has them. Nothing that exists may be written again.
    repo.existingProgrammeIds.mockResolvedValueOnce({
      venues: new Set(['mega-audi']),
      drafts: new Set(['sj26-18-1430-pitches-by-selected-tribal-rural-junicorns']),
      sessions: new Set(),
    });
    await render(<ContentScreen />);
    await fireEvent.press(screen.getByText('Add website programme as drafts'));
    await waitFor(() => expect(screen.getByText(/2 already existed/)).toBeTruthy());
    expect(repo.saveVenue).not.toHaveBeenCalledWith('mega-audi', expect.anything());
    expect(repo.createSessionDraft).not.toHaveBeenCalledWith(
      'sj26-18-1430-pitches-by-selected-tribal-rural-junicorns',
      expect.anything(),
      expect.anything(),
    );
  });
});
