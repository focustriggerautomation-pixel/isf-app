import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { HELPDESK_MODE_LABELS, SCAN_FRESH_MINUTES, type HelpdeskHealth, type HelpdeskScanLine } from '@isf/shared';
import { AppText, Badge, Banner, Button, Card, Screen } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';
import { HelpdeskIncidentsCard, HelpdeskModeCard } from './HelpdeskIncidents';

const STATUS_TONE = { PASS: 'success', FAIL: 'danger', SKIP: 'neutral' } as const;

function ScanLine({ line }: { line: HelpdeskScanLine }) {
  const { spacing } = useTheme();
  return (
    <View
      style={{ gap: spacing.xs }}
      accessible
      accessibilityLabel={`${line.area}: ${line.status}. ${line.detail}. Owner: ${line.owner}`}
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge label={line.status} tone={STATUS_TONE[line.status] ?? 'neutral'} />
        <AppText variant="label">{line.area}</AppText>
        {line.eventId ? (
          <AppText variant="caption" tone="muted">
            {line.eventId}
          </AppText>
        ) : null}
      </View>
      <AppText variant="caption" tone="muted">
        {line.detail}
      </AppText>
      {line.status === 'FAIL' ? (
        <AppText variant="caption" tone="danger">
          Call: {line.owner}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Help Desk health board (HDP-26 N-08, HDP-21 sections 5 to 7). Runs the scan and shows its result,
 * recent failure codes and each event's pack, so the on-call team needs no ops secret (HDP-23).
 */
export function HelpdeskHealthScreen() {
  const { spacing } = useTheme();
  const [data, setData] = useState<HelpdeskHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    repo
      .getHelpdeskHealth()
      .then(
        (d) => live && (setData(d), setError(null)),
        (e: unknown) => live && setError(toUserMessage(e)),
      )
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [nonce]);

  const refresh = () => {
    setBusy(true);
    setNonce((n) => n + 1);
  };
  const runScan = async () => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await repo.requestHelpdeskScan();
      setNote('The Help Desk is running the scan. Refresh in a minute to see the result.');
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const stale = data?.scanAgeMinutes == null || data.scanAgeMinutes > SCAN_FRESH_MINUTES;
  return (
    <Screen title="Help Desk health" subtitle="Scan, recent failures and pack state">
      {error ? <Banner tone="danger" title="Not done" message={error} /> : null}
      {note ? <Banner tone="success" title="Requested" message={note} /> : null}
      <Card>
        <AppText variant="heading">Scan</AppText>
        {data?.scan ? (
          <>
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
              <Badge
                label={data.scan.overall}
                tone={data.scan.overall === 'PASS' ? 'success' : data.scan.overall === 'FAIL' ? 'danger' : 'neutral'}
              />
              <AppText variant="caption" tone={stale ? 'warning' : 'muted'}>
                {formatDateTime(data.scan.at)}
                {data.scanAgeMinutes == null ? '' : ` · ${data.scanAgeMinutes} min ago`}
                {stale ? ' · run it again' : ''}
              </AppText>
            </View>
            {data.scan.lines.length ? (
              data.scan.lines.map((l, i) => <ScanLine key={`${l.area}-${l.eventId ?? ''}-${i}`} line={l} />)
            ) : (
              <AppText variant="caption" tone="muted">
                The saved scan has no lines.
              </AppText>
            )}
          </>
        ) : (
          <AppText variant="caption" tone="muted">
            No scan has run on this project yet.
          </AppText>
        )}
        <Button label="Run scan" icon="pulse-outline" onPress={runScan} loading={busy} />
        <Button label="Refresh" variant="secondary" icon="refresh-outline" onPress={refresh} loading={busy} />
      </Card>

      {data?.events[0] ? (
        <HelpdeskModeCard
          mode={data.events[0].mode}
          reason={data.events[0].modeReason}
          setAt={data.events[0].modeSetAt}
          onChanged={refresh}
        />
      ) : null}

      <Card>
        <AppText variant="heading">Failures in the last hour</AppText>
        {data?.failures.length ? (
          data.failures.map((f) => (
            <AppText key={f.code} variant="caption">
              {f.code}: {f.count}
            </AppText>
          ))
        ) : (
          <AppText variant="caption" tone="muted">
            None recorded.
          </AppText>
        )}
      </Card>

      <Card>
        <AppText variant="heading">Packs</AppText>
        {data?.events.map((e) => {
          const behind = e.newestRelease && e.activePackVersion && e.newestRelease.packVersion > e.activePackVersion;
          return (
            <View key={e.eventId} style={{ gap: spacing.xs }}>
              <AppText variant="label">{e.eventName}</AppText>
              <AppText variant="caption" tone={e.mode === 'normal' ? 'muted' : 'warning'}>
                Mode: {HELPDESK_MODE_LABELS[e.mode]}
              </AppText>
              <AppText variant="caption" tone={e.activePackVersion == null ? 'danger' : 'muted'}>
                {e.activePackVersion == null ? 'No active pack' : `v${e.activePackVersion} active`}
                {behind
                  ? ` · v${e.newestRelease!.packVersion} is ${e.newestRelease!.status}${
                      e.newestRelease!.errorCode ? ` (${e.newestRelease!.errorCode})` : ''
                    }`
                  : ''}
              </AppText>
            </View>
          );
        })}
      </Card>
      <HelpdeskIncidentsCard mode={data?.events[0]?.mode ?? 'normal'} />
    </Screen>
  );
}
