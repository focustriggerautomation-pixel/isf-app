import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { JuryHomeScreen, JuryScoreScreen } from './components/JurorScreens';
import type { JuryRoundBundle, JuryRoundModel, JuryScoreModel } from './models';
import { juryRepository } from './repository';

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => ({ entryId: 'e1', roundId: 'r1' }),
}));
jest.mock('@/features/announcements', () => ({ NotificationBell: () => null }));
jest.mock('@/features/auth', () => ({
  useSession: () => ({ uid: 'j1', displayName: 'Dr Mehta', role: 'jury' }),
}));
jest.mock('@/components/ui/confirm', () => ({
  confirmAction: jest.fn(async () => true),
  notify: jest.fn(),
}));

/** A subscription that delivers `data` once, like a live query's first result. */
const once =
  <T,>(data: T) =>
  () =>
  (onNext: (r: { data: T; fromCache: boolean }) => void) => {
    onNext({ data, fromCache: false });
    return () => {};
  };

const round: JuryRoundModel = {
  id: 'r1',
  name: 'Pitch round 1',
  description: '',
  status: 'open',
  jurorIds: ['j1'],
  openedAt: null,
  closedAt: null,
};

const score = (over: Partial<JuryScoreModel>): JuryScoreModel => ({
  id: 's1',
  roundId: 'r1',
  entryId: 'e1',
  jurorId: 'j1',
  marks: {},
  comment: '',
  status: 'draft',
  conflictReason: null,
  submittedAt: null,
  updatedAt: null,
  version: 1,
  ...over,
});

const bundle = (scores: JuryScoreModel[] = []): JuryRoundBundle => ({
  round,
  criteria: [
    {
      id: 'c1',
      roundId: 'r1',
      name: 'Innovation',
      description: 'How new is it?',
      maxScore: 10,
      weight: 60,
      sortOrder: 0,
    },
    { id: 'c2', roundId: 'r1', name: 'Market', description: '', maxScore: 5, weight: 40, sortOrder: 1 },
  ],
  entries: [
    {
      id: 'e1',
      roundId: 'r1',
      name: 'AgriSense',
      teamNames: 'Asha Rao',
      sector: 'Agritech',
      summary: '',
      pitchOrder: 1,
      registrationIds: [],
    },
    {
      id: 'e2',
      roundId: 'r1',
      name: 'BlueLoop',
      teamNames: '',
      sector: '',
      summary: '',
      pitchOrder: 2,
      registrationIds: [],
    },
  ],
  scores,
});

jest.mock('./repository', () => ({
  juryRepository: {
    subscribeRound: jest.fn(),
    subscribeRounds: jest.fn(),
    subscribeMyScores: jest.fn(),
    subscribeEntryCounts: jest.fn(),
    saveScore: jest.fn(async () => ({ scoreId: 's1', status: 'submitted', version: 2, total: 80 })),
    declareConflict: jest.fn(),
  },
}));
const repo = juryRepository as jest.Mocked<typeof juryRepository>;

beforeEach(() => {
  jest.clearAllMocks();
  repo.subscribeRound.mockImplementation(once(bundle()));
});

describe('JuryScoreScreen', () => {
  it('updates the weighted total as marks are tapped and submits a complete evaluation', async () => {
    await render(<JuryScoreScreen />);
    await waitFor(() => expect(screen.getByText('1. Innovation')).toBeTruthy());
    expect(screen.getByText('0 / 100')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('8 out of 10'));
    expect(screen.getByText('48 / 100')).toBeTruthy();
    expect(screen.getByText('1 criteria left')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('jury-submit'));
    expect(screen.getByText('Give a mark for: Market.')).toBeTruthy();
    expect(repo.saveScore).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('4 out of 5'));
    expect(screen.getByText('80 / 100')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('jury-submit'));
    await waitFor(() =>
      expect(repo.saveScore).toHaveBeenCalledWith({
        entryId: 'e1',
        marks: { c1: 8, c2: 4 },
        comment: '',
        submit: true,
        expectedVersion: undefined,
      }),
    );
    // Straight on to the next startup still to score.
    expect(mockReplace).toHaveBeenCalledWith('/(jury)/score/e2?roundId=r1');
  });

  it('saves a draft without needing every mark', async () => {
    repo.subscribeRound.mockImplementation(once(bundle([score({ marks: { c1: 6 }, version: 3 })])));
    await render(<JuryScoreScreen />);
    await waitFor(() => expect(screen.getByText('36 / 100')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('jury-save-draft'));
    await waitFor(() =>
      expect(repo.saveScore).toHaveBeenCalledWith(
        expect.objectContaining({ marks: { c1: 6 }, submit: false, expectedVersion: 3 }),
      ),
    );
  });

  it('shows a submitted evaluation read-only', async () => {
    repo.subscribeRound.mockImplementation(once(bundle([score({ marks: { c1: 10, c2: 5 }, status: 'submitted' })])));
    await render(<JuryScoreScreen />);
    await waitFor(() => expect(screen.getByText('Submitted · 100 / 100')).toBeTruthy());
    expect(screen.queryByTestId('jury-submit')).toBeNull();
    expect(screen.queryByText('Declare a conflict of interest')).toBeNull();
  });
});

describe('JuryHomeScreen', () => {
  it('lists the juror’s rounds with their progress', async () => {
    repo.subscribeRounds.mockImplementation(once([round]));
    repo.subscribeMyScores.mockImplementation(once([score({ status: 'submitted' })]));
    repo.subscribeEntryCounts.mockImplementation(once({ r1: 2 }));
    await render(<JuryHomeScreen />);
    await waitFor(() => expect(screen.getByText('Pitch round 1')).toBeTruthy());
    expect(screen.getByText('1 of 2 startups scored · tap to continue')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('jury-round-r1'));
    expect(mockPush).toHaveBeenCalledWith('/(jury)/round/r1');
  });
});
