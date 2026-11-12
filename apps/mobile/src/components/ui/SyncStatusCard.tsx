import { useWriteQueue } from '@/lib/offline';
import { formatDateTime } from '@/lib/time';
import { AppText } from './AppText';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';

/** Pending and failed offline writes (§12.3 "show pending and failed states clearly"). */
export function SyncStatusCard() {
  const { items, retry, discard, flush } = useWriteQueue();
  if (items.length === 0) return null;
  const failed = items.filter((i) => i.status === 'failed');
  return (
    <Card tone={failed.length ? 'danger' : 'warning'} testID="sync-status">
      <AppText variant="heading">Waiting to sync</AppText>
      <AppText tone="muted">
        These changes are saved on this device and are not done until the server confirms them.
      </AppText>
      {items.map((item) => (
        <Card key={item.operationId}>
          <Badge
            label={item.status === 'failed' ? 'FAILED' : 'PENDING SYNC'}
            tone={item.status === 'failed' ? 'danger' : 'warning'}
          />
          <AppText variant="bodyStrong">{item.label}</AppText>
          <AppText variant="caption" tone="muted">
            Saved {formatDateTime(item.createdAt)}
          </AppText>
          {item.error ? <AppText tone="danger">{item.error}</AppText> : null}
          {item.status === 'failed' ? (
            <>
              <Button label="Try again" variant="secondary" onPress={() => retry(item.operationId)} />
              <Button label="Discard" variant="ghost" onPress={() => discard(item.operationId)} />
            </>
          ) : null}
        </Card>
      ))}
      {failed.length !== items.length ? <Button label="Sync now" icon="sync-outline" onPress={() => flush()} /> : null}
    </Card>
  );
}
