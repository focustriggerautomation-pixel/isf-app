import { useState } from 'react';
import {
  EXPORT_TYPE_LABELS,
  EXPORT_TYPES,
  RESTRICTED_EXPORT_TYPES,
  type ExportReportResponse,
  type ExportType,
} from '@isf/shared';
import { AppText, Badge, Banner, Card, ReasonDialog, ResourceView, Screen, SectionHeader } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { saveCsv } from '../exportFile';
import { useExportJobs } from '../hooks/useAdmin';
import { adminRepository } from '../repository';

/**
 * Super Admin: permission-controlled, data-minimised, audited exports
 * (§10.6). Restricted exports ask for a reason first. Exports need a
 * connection and are never queued.
 */
export function ReportsScreen() {
  const jobs = useExportJobs();
  const [busy, setBusy] = useState<ExportType | null>(null);
  const [needsReason, setNeedsReason] = useState<ExportType | null>(null);
  const [result, setResult] = useState<ExportReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (type: ExportType, reason?: string) => {
    setBusy(type);
    setError(null);
    setResult(null);
    try {
      const res = await adminRepository.exportReport({ type, reason });
      setResult(res);
      await saveCsv(res.fileName, res.csv);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
      setNeedsReason(null);
    }
  };

  return (
    <Screen
      title="Reports & exports"
      subtitle="Every export is recorded in the audit log"
      showBack
      onRefresh={jobs.refresh}
    >
      {error ? <Banner tone="danger" title="Export failed" message={error} /> : null}
      {result ? (
        <Banner
          tone={result.truncated ? 'warning' : 'success'}
          title={`${result.fileName} — ${result.rowCount} rows`}
          message={
            result.truncated
              ? 'The export reached the row limit and was cut short. Contact the technical team for a full extract.'
              : 'Store the file securely and delete it when no longer needed.'
          }
        />
      ) : null}
      {EXPORT_TYPES.map((type) => {
        const restricted = RESTRICTED_EXPORT_TYPES.includes(type);
        return (
          <Card
            key={type}
            onPress={busy ? undefined : () => (restricted ? setNeedsReason(type) : void run(type))}
            accessibilityLabel={`Export ${EXPORT_TYPE_LABELS[type].title}`}
            accessibilityHint={restricted ? 'Asks for a reason first' : 'Creates a CSV file'}
            testID={`export-${type}`}
            tone={restricted ? 'warning' : 'default'}
          >
            <AppText variant="heading">{EXPORT_TYPE_LABELS[type].title}</AppText>
            <AppText variant="caption" tone="muted">
              {EXPORT_TYPE_LABELS[type].description}
            </AppText>
            {restricted ? <Badge label="RESTRICTED" tone="warning" /> : null}
            {busy === type ? <AppText variant="caption">Preparing…</AppText> : null}
          </Card>
        );
      })}
      <ReasonDialog
        visible={needsReason !== null}
        title={needsReason ? `Export ${EXPORT_TYPE_LABELS[needsReason].title}?` : ''}
        message="This file contains restricted personal or incident data. Why is it needed?"
        confirmLabel="Export"
        busy={busy !== null}
        onCancel={() => setNeedsReason(null)}
        onConfirm={(reason) => needsReason && run(needsReason, reason)}
      />
      <SectionHeader title="Recent exports" />
      <ResourceView resource={jobs} isEmpty={(l) => l.length === 0} empty={{ title: 'No exports yet' }}>
        {(list) =>
          list.map((j) => (
            <AppText key={j.id} variant="caption">
              {j.createdAt ? formatDateTime(j.createdAt) : '—'} ·{' '}
              {EXPORT_TYPE_LABELS[j.type as ExportType]?.title ?? j.type} · {j.rowCount} rows
              {j.reason ? ` — ${j.reason}` : ''}
            </AppText>
          ))
        }
      </ResourceView>
    </Screen>
  );
}
