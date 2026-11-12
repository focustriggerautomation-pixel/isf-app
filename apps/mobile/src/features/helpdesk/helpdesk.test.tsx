import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AskScreen } from './components/AskScreen';
import type { HelpdeskAction, HelpdeskReply } from './models';
import { errorReply, helpdeskRepository } from './repository';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }),
}));
jest.mock('@/lib/ids', () => ({ newOperationId: () => `op${Math.random().toString(36).slice(2, 12)}` }));
jest.mock('./fallback', () => ({
  useHelpdeskFallback: () => ({
    eventId: 'startup-jathara-2026',
    eventName: 'ISF Startup Jathara 2026',
    host: '',
    startDate: '2026-12-17',
    endDate: '2026-12-20',
    websiteUrl: null,
    safetyRoute: 'Go to the nearest volunteer.',
    emergencyGuidance: 'Call 112.',
    contacts: [{ label: 'Help desk', phone: '+91 90000 11111', email: null, hours: null }],
    answers: [],
    packVersion: 1,
    builtAt: '2026-11-07T00:00:00Z',
  }),
  FallbackCard: jest.requireActual('./fallback').FallbackCard,
}));
jest.mock('@/features/schedule/hooks/useEventContent', () => ({
  useEventInfo: () => ({ data: { id: 'startup-jathara-2026' } }),
}));
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 'user-token' } } }) } }),
}));

const reply = (over: Partial<HelpdeskReply>): HelpdeskReply => ({
  ...errorReply('trace-1', ''),
  outcome: 'answer',
  ...over,
});

const fake = (handler: (a: HelpdeskAction) => Partial<HelpdeskReply>) =>
  jest.spyOn(helpdeskRepository, 'send').mockImplementation(async (a) => reply(handler(a)));

afterEach(() => jest.restoreAllMocks());

describe('Ask screen (HDP-09 section 2)', () => {
  it('greets with quick prompts, answers with an as-of label, and records fixed-reason feedback', async () => {
    const send = fake((a) => {
      if (a.type === 'start')
        return { outcome: 'greeting', text: 'Hello.', suggestions: [{ id: 'qp-1', label: 'When is lunch?' }] };
      if (a.type === 'ask')
        return {
          text: 'Lunch is at 13:00.',
          answerId: 'lunch',
          source: { asOf: '2026-12-18T07:30:00Z', updatedAt: '' },
        };
      return { outcome: 'feedback_recorded', text: '' };
    });
    await render(<AskScreen />);
    await fireEvent.press(await screen.findByText('When is lunch?'));
    expect(await screen.findByText('Lunch is at 13:00.')).toBeTruthy();
    expect(screen.getByText(/As of 18 Dec/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Report a problem with this answer'));
    await fireEvent.press(screen.getByText('Out of date'));
    await waitFor(() =>
      expect(send).toHaveBeenLastCalledWith(
        { type: 'feedback', answerId: 'lunch', reason: 'out_of_date' },
        'startup-jathara-2026',
      ),
    );
    expect(await screen.findByText('Thank you. We will check this answer.')).toBeTruthy();
  });

  it('shows the safety block first and the reference on errors', async () => {
    fake((a) =>
      a.type === 'start'
        ? { outcome: 'greeting', text: 'Hello.' }
        : a.type === 'ask' && a.message.includes('unsafe')
          ? {
              outcome: 'refusal',
              text: 'Please get help now.',
              safety: { route: 'Go to the nearest volunteer.', guidance: 'Call 112.', contacts: [] },
            }
          : { outcome: 'error', text: 'Could not reach the help desk.', traceId: 'trace-xyz' },
    );
    await render(<AskScreen />);
    await screen.findByText('Hello.');
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'I feel unsafe');
    await fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText('Go to the nearest volunteer.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'anything');
    await fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText('Reference: trace-xyz')).toBeTruthy();
    // HD-20: the static fallback appears when the help desk cannot answer.
    expect(screen.getByTestId('helpdesk-fallback')).toBeTruthy();
    expect(screen.getByText('Help desk · +91 90000 11111')).toBeTruthy();
  });

  it('a help request shows exactly what will be sent, then sends it once with an operation ID', async () => {
    const send = fake((a) => {
      if (a.type === 'start')
        return { outcome: 'greeting', text: 'Hello.', handover: { available: true, suggested: false } };
      if (a.type === 'handover' && !a.confirm)
        return { outcome: 'handover_preview', text: 'Check this.', handoverText: 'Lost my bag [removed]' };
      return { outcome: 'handover_sent', text: 'Sent to the help desk.' };
    });
    await render(<AskScreen />);
    await fireEvent.press(await screen.findByText('Ask a person instead'));
    await fireEvent.changeText(screen.getByLabelText('What do you need help with?'), 'Lost my bag, password 1234');
    await fireEvent.press(screen.getByText('Review before sending'));
    expect((await screen.findByTestId('handover-preview')).props.children).toBe('Lost my bag [removed]');
    await fireEvent.press(screen.getByText('Send request'));
    await waitFor(() =>
      expect(send).toHaveBeenLastCalledWith(
        {
          type: 'handover',
          description: 'Lost my bag [removed]',
          confirm: true,
          operationId: expect.stringMatching(/^[A-Za-z0-9]{8,}$/),
        },
        'startup-jathara-2026',
      ),
    );
    expect(await screen.findByText('Sent to the help desk.')).toBeTruthy();
  });

  // Jatha (the mascot) does not forward its `state` prop onto the rendered host node in this
  // RNTL version, so each state is asserted via a per-state testID (`jatha-mascot-<state>`)
  // rather than `.props.state`, the same adaptation Task 2's own JathaMascot tests used. The
  // mascot's root View is also `accessibilityElementsHidden`/`importantForAccessibility`
  // ("no-hide-descendants", per Task 2), which RNTL's testID queries skip by default, so every
  // lookup here passes `includeHiddenElements: true`, exactly like JathaMascot's own test does.
  const mascot = (state: string) => screen.getByTestId(`jatha-mascot-${state}`, { includeHiddenElements: true });
  const findMascot = (state: string) => screen.findByTestId(`jatha-mascot-${state}`, { includeHiddenElements: true });

  it('shows Jatha thinking while a reply is pending, then success, then idle', async () => {
    let resolveReply!: (r: Partial<HelpdeskReply>) => void;
    const pending = new Promise<Partial<HelpdeskReply>>((r) => {
      resolveReply = r;
    });
    jest.useFakeTimers();
    jest.spyOn(helpdeskRepository, 'send').mockImplementation(async (a) => {
      if (a.type === 'start') return reply({ outcome: 'greeting', text: 'Hello.' });
      return reply(await pending);
    });
    await render(<AskScreen />);
    await findMascot('idle'); // idle after greeting resolves

    await fireEvent.changeText(screen.getByLabelText('Your question'), 'When is lunch?');
    await fireEvent.press(screen.getByLabelText('Send'));
    expect(mascot('thinking')).toBeTruthy();

    resolveReply({ text: 'Lunch is at 13:00.' });
    await screen.findByText('Lunch is at 13:00.');
    expect(mascot('success')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(mascot('idle')).toBeTruthy();
    jest.useRealTimers();
  });

  it('never flashes success for an error reply (goes straight to idle, not through success)', async () => {
    jest
      .spyOn(helpdeskRepository, 'send')
      .mockImplementation(async (a) =>
        a.type === 'start'
          ? reply({ outcome: 'greeting', text: 'Hello.' })
          : errorReply('trace-1', 'Could not reach the help desk.'),
      );
    await render(<AskScreen />);
    await findMascot('idle');
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'When is lunch?');
    await fireEvent.press(screen.getByLabelText('Send'));
    await screen.findByText('Could not reach the help desk.');
    // The reply has resolved and rendered: never passes through "success" for an error reply.
    expect(screen.queryByTestId('jatha-mascot-success', { includeHiddenElements: true })).toBeNull();
    expect(mascot('idle')).toBeTruthy();
  });

  it('never flashes success for a miss (refusal/not_found outcomes)', async () => {
    const send = jest
      .spyOn(helpdeskRepository, 'send')
      .mockImplementation(async (a) =>
        a.type === 'start'
          ? reply({ outcome: 'greeting', text: 'Hello.' })
          : reply({ outcome: 'refusal', text: "I can't help with that." }),
      );
    await render(<AskScreen />);
    await findMascot('idle');
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'something off-topic');
    await fireEvent.press(screen.getByLabelText('Send'));
    await screen.findByText("I can't help with that.");
    expect(screen.queryByTestId('jatha-mascot-success', { includeHiddenElements: true })).toBeNull();
    expect(mascot('idle')).toBeTruthy();

    send.mockImplementation(async (a) =>
      a.type === 'start'
        ? reply({ outcome: 'greeting', text: 'Hello.' })
        : reply({ outcome: 'not_found', text: 'I could not find an answer to that.' }),
    );
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'something unknown');
    await fireEvent.press(screen.getByLabelText('Send'));
    await screen.findByText('I could not find an answer to that.');
    expect(screen.queryByTestId('jatha-mascot-success', { includeHiddenElements: true })).toBeNull();
    expect(mascot('idle')).toBeTruthy();
  });

  it('never flashes success for a reply carrying a safety block, even with a non-miss outcome', async () => {
    jest.spyOn(helpdeskRepository, 'send').mockImplementation(async (a) =>
      a.type === 'start'
        ? reply({ outcome: 'greeting', text: 'Hello.' })
        : reply({
            outcome: 'answer',
            text: 'Please get help now.',
            safety: { route: 'Go to the nearest volunteer.', guidance: 'Call 112.', contacts: [] },
          }),
    );
    await render(<AskScreen />);
    await findMascot('idle');
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'I feel unsafe');
    await fireEvent.press(screen.getByLabelText('Send'));
    await screen.findByText('Please get help now.');
    expect(screen.queryByTestId('jatha-mascot-success', { includeHiddenElements: true })).toBeNull();
    expect(mascot('idle')).toBeTruthy();
  });

  it('returns to idle on its own if typing stops without a send (eventId not yet loaded)', async () => {
    jest.useFakeTimers();
    jest
      .spyOn(helpdeskRepository, 'send')
      .mockImplementation(async (a) =>
        reply(a.type === 'start' ? { outcome: 'greeting', text: 'Hello.' } : { text: 'unused' }),
      );
    await render(<AskScreen />);
    await findMascot('idle');
    await fireEvent.changeText(screen.getByLabelText('Your question'), 'partial question');
    expect(mascot('listening')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(mascot('idle')).toBeTruthy();
    jest.useRealTimers();
  });
});

describe('helpdesk repository', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('posts to the helpdesk function with the user token and the event ID', async () => {
    const calls: [string, RequestInit][] = [];
    global.fetch = jest.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify(reply({ text: 'ok', traceId: 't' })), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await helpdeskRepository.send({ type: 'start' }, 'startup-jathara-2026');
    expect(r.text).toBe('ok');
    expect(calls[0]![0]).toMatch(/\/functions\/v1\/helpdesk$/);
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer user-token');
    expect(JSON.parse(calls[0]![1].body as string)).toEqual({ type: 'start', eventId: 'startup-jathara-2026' });
  });

  it('turns network failures and non-JSON replies into a safe error reply with a trace ID', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const r = await helpdeskRepository.send({ type: 'start' }, 'startup-jathara-2026');
    expect(r.outcome).toBe('error');
    expect(r.traceId).toMatch(/^[A-Za-z0-9]+$/);
    global.fetch = jest.fn(async () => new Response('<html>', { status: 502 })) as unknown as typeof fetch;
    expect((await helpdeskRepository.send({ type: 'start' }, 'startup-jathara-2026')).outcome).toBe('error');
  });
});
