import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { DashboardStats, ExportReportResponse } from '@isf/shared';
import { DASHBOARD_DEFINITIONS } from '@isf/shared';
import { DashboardScreen } from './components/DashboardScreen';
import { ReportsScreen } from './components/ReportsScreen';
import { saveCsv } from './exportFile';
import { adminRepository } from './repository';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }) }));
// The header bell reads the signed-in session; it has its own place in the app, not in these tests.
jest.mock('@/features/announcements', () => ({ NotificationBell: () => null }));
jest.mock('./exportFile', () => ({ saveCsv: jest.fn(async () => {}) }));
jest.mock('./repository', () => ({
  adminRepository: {
    dashboard: jest.fn(),
    exportReport: jest.fn(),
    // Recent exports list: an empty, confirmed result.
    subscribeExportJobs: () => (onNext: (r: { data: unknown[]; fromCache: boolean }) => void) => {
      onNext({ data: [], fromCache: false });
      return () => {};
    },
  },
}));

const repo = adminRepository as jest.Mocked<typeof adminRepository>;

const stats: DashboardStats = {
  generatedAt: '2026-12-18T04:30:00.000Z',
  registrations: { total: 120, approved: 90, pending: 25, checkedIn: 60 },
  volunteers: { active: 40 },
  tasks: { open: 12, completed: 30, overdue: 2, blocked: 1, awaitingReview: 3 },
  assistance: { pending: 4, escalated: 1 },
  teams: [
    {
      teamId: 'food',
      name: 'Food & Facilities',
      status: 'active',
      members: 6,
      openTasks: 5,
      blockedTasks: 1,
      overdueTasks: 2,
      completedTasks: 9,
      staffingRequests: 1,
    },
  ],
};

const csv: ExportReportResponse = {
  jobId: 'job-1',
  fileName: 'isf-jathara-travel-20261218-1000.csv',
  mimeType: 'text/csv',
  rowCount: 3,
  truncated: false,
  csv: 'Reference\r\n',
};

beforeEach(() => jest.clearAllMocks());

describe('DashboardScreen (§10.1)', () => {
  it('shows server figures with their documented definitions and IST time', async () => {
    repo.dashboard.mockResolvedValue(stats);
    await render(<DashboardScreen />);
    await waitFor(() => expect(screen.getAllByText('120').length).toBeGreaterThan(0));
    expect(screen.getByText(DASHBOARD_DEFINITIONS.overdueTasks)).toBeTruthy();
    expect(screen.getByText('1 need staff')).toBeTruthy();
    expect(screen.getByText(/18 Dec · 10:00 IST/)).toBeTruthy();
  });

  it('shows an error with retry when the dashboard cannot load', async () => {
    repo.dashboard.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'functions/unavailable' }));
    await render(<DashboardScreen />);
    await waitFor(() => expect(screen.getByText('Try again')).toBeTruthy());
    repo.dashboard.mockResolvedValue(stats);
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.getAllByText('120').length).toBeGreaterThan(0));
  });
});

describe('ReportsScreen (§10.6)', () => {
  it('exports an unrestricted report straight away and hands the file to the user', async () => {
    repo.exportReport.mockResolvedValue({ ...csv, fileName: 'isf-jathara-registrations.csv' });
    await render(<ReportsScreen />);
    await fireEvent.press(screen.getByTestId('export-registrations'));
    await waitFor(() => expect(saveCsv).toHaveBeenCalledWith('isf-jathara-registrations.csv', 'Reference\r\n'));
    expect(repo.exportReport).toHaveBeenCalledWith({ type: 'registrations', reason: undefined });
  });

  it('asks for a reason before a restricted export', async () => {
    repo.exportReport.mockResolvedValue(csv);
    await render(<ReportsScreen />);
    await fireEvent.press(screen.getByTestId('export-travel'));
    expect(repo.exportReport).not.toHaveBeenCalled();
    await fireEvent.changeText(
      screen.getByLabelText('Reason (recorded in the audit log)'),
      'Pickup roster for the transport team',
    );
    await fireEvent.press(screen.getByText('Export'));
    await waitFor(() =>
      expect(repo.exportReport).toHaveBeenCalledWith({
        type: 'travel',
        reason: 'Pickup roster for the transport team',
      }),
    );
    await waitFor(() => expect(screen.getByText(/3 rows/)).toBeTruthy());
  });
});
