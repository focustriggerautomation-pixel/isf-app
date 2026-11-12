import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FaqFormScreen, HelpdeskItemFormScreen } from './components/ContentForms';
import { contentRepository } from './contentRepository';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('./contentRepository', () => {
  const empty = () => (onNext: (r: { data: unknown[]; fromCache: boolean }) => void) => {
    onNext({ data: [], fromCache: false });
    return () => {};
  };
  return {
    contentRepository: {
      saveHelpdeskItem: jest.fn(async () => ({ id: 'new-id', version: 1 })),
      saveFaq: jest.fn(async () => {}),
      newHelpdeskItemId: () => 'new-id',
      newFaqId: () => 'faq-id',
      subscribeHelpdeskItems: empty(),
      subscribeFaqs: empty(),
    },
  };
});

const repo = contentRepository as jest.Mocked<typeof contentRepository>;

beforeEach(() => jest.clearAllMocks());

describe('AI Help Desk item form (HDP-08)', () => {
  it('saves a new answer through the api with the default public audience', async () => {
    await render(<HelpdeskItemFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Intent'), 'food.lunch_time');
    await fireEvent.changeText(screen.getByLabelText('Text (English)'), 'Lunch is served in the main hall.');
    await fireEvent.changeText(
      screen.getByLabelText('Ways people ask this (one per line)'),
      'when is lunch\n  lunch time  \n',
    );
    await fireEvent.press(screen.getByText('Save item'));
    await waitFor(() => expect(repo.saveHelpdeskItem).toHaveBeenCalledTimes(1));
    expect(repo.saveHelpdeskItem).toHaveBeenCalledWith(
      'new-id',
      expect.objectContaining({
        kind: 'answer',
        intent: 'food.lunch_time',
        text: 'Lunch is served in the main hall.',
        audience: ['public'],
        questionVariants: ['when is lunch', 'lunch time'],
        published: false,
        requiresLookup: null,
      }),
    );
  });

  it('refuses a time-sensitive answer without a valid-until time', async () => {
    await render(<HelpdeskItemFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Intent'), 'food.lunch_time');
    await fireEvent.changeText(screen.getByLabelText('Text (English)'), 'Lunch at 13:00.');
    await fireEvent(screen.getByLabelText('Time-sensitive (needs a valid-until time)'), 'valueChange', true);
    await fireEvent.press(screen.getByText('Save item'));
    await waitFor(() => expect(screen.getByText('Time-sensitive answers need a "valid until" date')).toBeTruthy());
    expect(repo.saveHelpdeskItem).not.toHaveBeenCalled();
  });

  it('rejects a valid-until time that is not in IST input format', async () => {
    await render(<HelpdeskItemFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Intent'), 'food.lunch_time');
    await fireEvent.changeText(screen.getByLabelText('Text (English)'), 'Lunch at 13:00.');
    await fireEvent.changeText(screen.getByLabelText('Valid until (IST)'), 'tomorrow');
    await fireEvent.press(screen.getByText('Save item'));
    await waitFor(() => expect(screen.getByText('Use YYYY-MM-DD HH:MM (IST)')).toBeTruthy());
    expect(repo.saveHelpdeskItem).not.toHaveBeenCalled();
  });
});

describe('FAQ form Help Desk fields (R-02)', () => {
  it('sends the audience and question variants with the FAQ', async () => {
    await render(<FaqFormScreen />);
    await fireEvent.changeText(screen.getByLabelText('Question'), 'Where is the venue?');
    await fireEvent.changeText(screen.getByLabelText('Answer'), 'GIET University, Gunupur.');
    await fireEvent.press(screen.getByLabelText('Staff'));
    await fireEvent.changeText(screen.getByLabelText('Other ways people ask this (one per line)'), 'venue location');
    await fireEvent.press(screen.getByText('Save FAQ'));
    await waitFor(() => expect(repo.saveFaq).toHaveBeenCalledTimes(1));
    expect(repo.saveFaq).toHaveBeenCalledWith(
      'faq-id',
      expect.objectContaining({ audience: ['public', 'staff'], questionVariants: ['venue location'] }),
    );
  });
});
