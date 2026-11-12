import { render, screen } from '@testing-library/react-native';
import type { CheckInResponse } from '@isf/shared';
import { CheckInResultCard } from './components/CheckInResultCard';

const response = (outcome: CheckInResponse['outcome']): CheckInResponse => ({
  outcome,
  checkedInAt: '2026-12-18T04:00:00.000Z',
  checkedInByName: 'Desk One',
  registration: {
    registrationId: 'r1',
    referenceCode: 'ISF26-AB12CD34',
    fullName: 'Asha Rao',
    organisation: 'GIET',
    category: 'student',
    status: 'approved',
    checkInStatus: 'checked_in',
    checkedInAt: '2026-12-18T04:00:00.000Z',
    volunteerName: null,
    volunteerUserId: null,
    phoneLast4: '3210',
    pickupRequired: true,
  },
});

describe('check-in result', () => {
  it('confirms a new check-in with minimised details', async () => {
    await render(<CheckInResultCard state={{ kind: 'done', response: response('checked_in') }} />);
    expect(screen.getByText('Checked in')).toBeTruthy();
    expect(screen.getByText('Asha Rao')).toBeTruthy();
    expect(screen.getByText('•••• 3210')).toBeTruthy();
    expect(screen.getByText('Pickup requested')).toBeTruthy();
  });

  it('tells desk staff a duplicate scan created nothing new', async () => {
    await render(<CheckInResultCard state={{ kind: 'done', response: response('already_checked_in') }} />);
    expect(screen.getByText('Already checked in')).toBeTruthy();
    expect(screen.getByText(/No new check-in was recorded/)).toBeTruthy();
    expect(screen.getByText(/09:30 IST by Desk One/)).toBeTruthy();
  });

  it('shows clear errors', async () => {
    await render(
      <CheckInResultCard state={{ kind: 'error', message: 'This QR code is not a valid ISF Jathara pass.' }} />,
    );
    expect(screen.getByText('Not checked in')).toBeTruthy();
  });
});
