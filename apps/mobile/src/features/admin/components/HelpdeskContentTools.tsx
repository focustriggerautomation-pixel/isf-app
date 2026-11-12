import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  GOLDEN_CSV_TEMPLATE,
  GOLDEN_MIN_QUESTIONS,
  HELPDESK_ANSWERS_CSV_TEMPLATE,
  type HelpdeskImportResult,
  type HelpdeskReadiness,
} from '@isf/shared';
import { AppText, Badge, Banner, Button, Card, ChipGroup } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';
import { saveCsv } from '../exportFile';

async function pickCsv(): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain'],
    copyToCacheDirectory: true,
  });
  const asset = picked.assets?.[0];
  if (picked.canceled || !asset) return null;
  return asset.file ? asset.file.text() : new File(asset.uri).text();
}

function ImportResult({ result }: { result: HelpdeskImportResult }) {
  const t = result.totals;
  return (
    <>
      <Banner
        tone={t.rejected ? 'warning' : 'success'}
        title={`${t.received} rows read`}
        message={`${t.created} new · ${t.updated} updated · ${t.skipped} skipped · ${t.rejected} rejected`}
      />
      {result.rows
        .filter((r) => r.message)
        .slice(0, 30)
        .map((r) => (
          <AppText
            key={`${r.row}-${r.id ?? ''}`}
            variant="caption"
            tone={r.outcome === 'rejected' ? 'danger' : 'warning'}
          >
            Row {r.row}
            {r.id ? ` (${r.id})` : ''}: {r.message}
          </AppText>
        ))}
    </>
  );
}

/** HDP-14 section 5, computed live. */
function ReadinessCard() {
  const { spacing } = useTheme();
  const [data, setData] = useState<HelpdeskReadiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let live = true;
    repo
      .getHelpdeskReadiness()
      .then(
        (d) => live && (setData(d), setError(null)),
        (e: unknown) => live && setError(toUserMessage(e)),
      )
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [nonce]);
  const load = () => {
    setBusy(true);
    setNonce((n) => n + 1);
  };

  return (
    <Card>
      <AppText variant="heading">Pack readiness</AppText>
      <AppText variant="caption" tone="muted">
        What the AI Help Desk still needs from the organisers before launch (HDP-14).
      </AppText>
      {error ? <Banner tone="danger" title="Could not load" message={error} /> : null}
      {data ? (
        <>
          <Badge label={data.ready ? 'READY' : 'NOT READY'} tone={data.ready ? 'success' : 'warning'} />
          {data.items.map((i) => (
            <View
              key={i.key}
              style={{ gap: spacing.xs }}
              accessible
              accessibilityLabel={`${i.label}: ${i.ready ? 'ready' : 'not ready'}. ${i.detail}`}
            >
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                <Badge label={i.ready ? 'Yes' : 'No'} tone={i.ready ? 'success' : 'warning'} />
                <AppText variant="label">{i.label}</AppText>
              </View>
              <AppText variant="caption" tone="muted">
                {i.detail}
              </AppText>
            </View>
          ))}
        </>
      ) : null}
      <Button label="Refresh" variant="secondary" icon="refresh-outline" onPress={load} loading={busy} />
    </Card>
  );
}

/** The organisers' question list (HDP-14 section 2): saved as drafts, published one by one. */
function AnswersImportCard() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HelpdeskImportResult | null>(null);
  const run = async () => {
    setError(null);
    const csv = await pickCsv();
    if (!csv) return;
    setBusy(true);
    try {
      setResult(await repo.importHelpdeskAnswers(csv));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <AppText variant="heading">Import organisers&apos; answers (CSV)</AppText>
      <AppText variant="caption" tone="muted">
        The question list from the organisers, one answer per row. Every row is saved as a draft: nothing is shown to
        users until an approver publishes it. Separate question variants with &quot;;&quot;. Up to 500 rows per file.
      </AppText>
      <Button
        label="Download the template"
        variant="ghost"
        icon="download-outline"
        onPress={() => saveCsv('helpdesk-answers-template.csv', HELPDESK_ANSWERS_CSV_TEMPLATE)}
      />
      <Button label="Choose CSV and import" icon="cloud-upload-outline" onPress={run} loading={busy} />
      {error ? <Banner tone="danger" title="Import failed" message={error} /> : null}
      {result ? <ImportResult result={result} /> : null}
    </Card>
  );
}

/** Golden questions (HDP-22 section 2): at least 100 per event, run by the scan on the active pack. */
function GoldenCard() {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [result, setResult] = useState<HelpdeskImportResult | null>(null);
  const importFile = async () => {
    setError(null);
    setNote(null);
    const csv = await pickCsv();
    if (!csv) return;
    setBusy(true);
    try {
      setResult(await repo.importGoldenQuestions(csv, mode === 'replace'));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const runSet = async () => {
    setError(null);
    setBusy(true);
    try {
      await repo.requestHelpdeskScan();
      setNote('The Help Desk is running the golden set. Refresh "Pack readiness" in a minute to see the result.');
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <AppText variant="heading">Golden set</AppText>
      <AppText variant="caption" tone="muted">
        At least {GOLDEN_MIN_QUESTIONS} test questions with the outcome each must get, including paraphrases, typos,
        Hinglish, safety, manipulation and personal-data attempts. Columns: id, question, channel, audience, expect,
        answerId.
      </AppText>
      <ChipGroup
        options={[
          { value: 'merge', label: 'Add or update' },
          { value: 'replace', label: 'Replace the whole set' },
        ]}
        selected={[mode]}
        onToggle={setMode}
        accessibilityLabel="How to import golden questions"
      />
      <Button
        label="Download the template"
        variant="ghost"
        icon="download-outline"
        onPress={() => saveCsv('helpdesk-golden-template.csv', GOLDEN_CSV_TEMPLATE)}
      />
      <Button label="Choose CSV and import" icon="cloud-upload-outline" onPress={importFile} loading={busy} />
      <Button label="Run golden set" variant="secondary" icon="play-outline" onPress={runSet} loading={busy} />
      {error ? <Banner tone="danger" title="Not done" message={error} /> : null}
      {note ? <Banner tone="success" title="Requested" message={note} /> : null}
      {result ? <ImportResult result={result} /> : null}
    </Card>
  );
}

/** Phase 7 (HDP-31): tools for the organisers' content. */
export function HelpdeskContentTools() {
  return (
    <>
      <ReadinessCard />
      <AnswersImportCard />
      <GoldenCard />
    </>
  );
}
