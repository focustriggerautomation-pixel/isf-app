import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { type ImportResponse } from '@isf/shared';
import { AppText, Banner, Button, Card, ChipGroup } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { newOperationId } from '@/lib/ids';
import { registrationsRepository } from '../repository';

/**
 * Admin CSV import of registrations: the event's Google Form responses as Google Sheets
 * exports them, or a website export. Nothing external is contacted (requirement 8).
 * Re-importing updates people (by e-mail, or by source ID) instead of duplicating them.
 */
export function ImportCsvCard() {
  const [source, setSource] = useState<'website' | 'csv_import'>('csv_import');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);

  const pickAndImport = async () => {
    setError(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain'],
      copyToCacheDirectory: true,
    });
    const asset = picked.assets?.[0];
    if (picked.canceled || !asset) return;
    setBusy(true);
    try {
      const csv = asset.file ? await asset.file.text() : await new File(asset.uri).text();
      setResult(await registrationsRepository.importCsv({ operationId: newOperationId(), sourceSystem: source, csv }));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">Import registrations (CSV)</AppText>
      <AppText tone="muted">
        Google Form: in the responses sheet choose File → Download → Comma-separated values, then pick that file here.
        People are matched to their app account by the e-mail on the form and arrive as Submitted; approving someone
        issues their pass. Importing the sheet again updates people instead of adding them twice. Up to 500 rows per
        file.
      </AppText>
      <ChipGroup
        options={[
          { value: 'csv_import', label: 'Google Form export' },
          { value: 'website', label: 'Website export' },
        ]}
        selected={[source]}
        onToggle={setSource}
        accessibilityLabel="Source of the CSV"
      />
      <Button label="Choose CSV and import" icon="cloud-upload-outline" onPress={pickAndImport} loading={busy} />
      {error ? <Banner tone="danger" title="Import failed" message={error} /> : null}
      {result ? (
        <Banner
          tone={result.totals.rejected ? 'warning' : 'success'}
          title={`Imported ${result.totals.received} rows`}
          message={`${result.totals.created} new · ${result.totals.updated} updated · ${result.totals.unchanged} unchanged · ${result.totals.stale} older than stored · ${result.totals.rejected} rejected`}
        />
      ) : null}
      {result?.results
        .filter((r) => r.outcome === 'rejected' || r.message)
        .slice(0, 20)
        .map((r) => (
          <AppText
            key={`${r.row}-${r.sourceRecordId}`}
            variant="caption"
            tone={r.outcome === 'rejected' ? 'danger' : 'warning'}
          >
            Row {r.row} {r.sourceRecordId ? `(${r.sourceRecordId})` : ''}: {r.message}
          </AppText>
        ))}
    </Card>
  );
}
