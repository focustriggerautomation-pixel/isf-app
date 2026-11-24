import { useState } from 'react';
import { TEAMS, type TeamImportResult } from '@isf/shared';
import { AppText, Banner, Button, Card } from '@/components/ui';
import { teamsRepository } from '@/features/teams';
import { toUserMessage } from '@/lib/errors';
import { saveCsv } from '../exportFile';
import { pickCsv } from '../pickCsv';

/** The import file's columns with one row per team; imported as it is, it creates the eight teams. */
export const TEAMS_CSV_TEMPLATE = ['team,email,name,position', ...TEAMS.map((t) => `"${t.name}",,,`)].join('\n') + '\n';

/** Super Admin: create the teams and place people from the organisers' list (importTeamsCsv). */
export function ImportTeamsCard() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TeamImportResult | null>(null);

  const importFile = async () => {
    setError(null);
    try {
      const csv = await pickCsv();
      if (csv === null) return;
      setBusy(true);
      setResult(await teamsRepository.importCsv(csv));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = async () => {
    setError(null);
    try {
      await saveCsv('teams-template.csv', TEAMS_CSV_TEMPLATE);
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  const t = result?.totals;
  return (
    <Card>
      <AppText variant="heading">Import teams (CSV)</AppText>
      <AppText tone="muted">
        Columns: team (name or ID), email, name, position (member, lead or coordinator; member when empty). A row with
        only a team creates that team. People without an account get one with the matching role and set their password
        with &quot;Forgot password&quot;; a visitor becomes a volunteer, lead or faculty coordinator. Other roles and an
        existing coordinator are never changed: those rows are listed below. Importing the same file again changes
        nothing. Up to 500 rows.
      </AppText>
      <Button label="Download template" variant="secondary" icon="download-outline" onPress={downloadTemplate} />
      <Button label="Choose CSV and import" icon="cloud-upload-outline" onPress={importFile} loading={busy} />
      {error ? <Banner tone="danger" title="Import failed" message={error} /> : null}
      {result && t ? (
        <Banner
          tone={t.rejected ? 'warning' : 'success'}
          title={`${t.received} rows read`}
          message={`${result.teamsCreated} teams created · ${t.added} added · ${t.unchanged} unchanged · ${t.rejected} rejected`}
        />
      ) : null}
      {result?.rows
        .filter((r) => r.message)
        .slice(0, 50)
        .map((r) => (
          <AppText key={r.row} variant="caption" tone="danger">
            Row {r.row}: {r.message}
          </AppText>
        ))}
    </Card>
  );
}
