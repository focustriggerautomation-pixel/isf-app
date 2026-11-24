import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { TEAMS, type TeamImportResult } from '@isf/shared';
import { teamsRepository } from '@/features/teams';
import { ImportTeamsCard, TEAMS_CSV_TEMPLATE } from './components/ImportTeamsCard';
import { saveCsv } from './exportFile';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('./exportFile', () => ({ saveCsv: jest.fn(async () => undefined) }));

const result: TeamImportResult = {
  teamsCreated: 8,
  totals: { received: 9, added: 8, unchanged: 0, rejected: 1 },
  rows: [
    {
      row: 9,
      team: 'Catering',
      email: null,
      outcome: 'rejected',
      message: '"Catering" is not one of the eight teams.',
    },
  ],
};

describe('Team import card (Super Admin → Teams)', () => {
  it('imports the chosen CSV and shows what happened, row by row', async () => {
    const csv = 'team,email,name,position\nsafety,,,';
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///teams.csv', name: 'teams.csv', file: { text: async () => csv } }],
    } as never);
    const importCsv = jest.spyOn(teamsRepository, 'importCsv').mockResolvedValue(result);
    await render(<ImportTeamsCard />);
    await fireEvent.press(screen.getByText('Choose CSV and import'));
    await waitFor(() => expect(importCsv).toHaveBeenCalledWith(csv));
    expect(await screen.findByText('8 teams created · 8 added · 0 unchanged · 1 rejected')).toBeTruthy();
    expect(screen.getByText('Row 9: "Catering" is not one of the eight teams.')).toBeTruthy();
  });

  it('offers a template that lists the eight teams, so importing it as it is creates them all', async () => {
    await render(<ImportTeamsCard />);
    await fireEvent.press(screen.getByText('Download template'));
    expect(saveCsv).toHaveBeenCalledWith('teams-template.csv', TEAMS_CSV_TEMPLATE);
    const lines = TEAMS_CSV_TEMPLATE.trim().split('\n');
    expect(lines[0]).toBe('team,email,name,position');
    expect(lines.slice(1)).toEqual(TEAMS.map((t) => `"${t.name}",,,`));
  });
});
