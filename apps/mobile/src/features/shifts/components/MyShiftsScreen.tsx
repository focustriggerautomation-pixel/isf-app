import { useMemo, useState } from 'react';
import { Banner, Button, ResourceView, Screen } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useNow } from '@/lib/time';
import { useMyAttendance, useMyShifts, useRecordAttendance } from '../hooks/useShifts';
import type { ShiftModel } from '../models';
import { ShiftCard } from './ShiftCard';

/** Volunteer/desk: my shifts with clock in/out (works offline; syncs later). */
export function MyShiftsScreen({ showBack = false }: { showBack?: boolean }) {
  const shifts = useMyShifts();
  const attendance = useMyAttendance();
  const record = useRecordAttendance();
  const [message, setMessage] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    text?: string;
  } | null>(null);
  const byShift = useMemo(() => new Map((attendance.data ?? []).map((a) => [a.shiftId, a])), [attendance.data]);
  const now = useNow();
  const upcoming = useMemo(
    () => (shifts.data ?? []).filter((s) => Date.parse(s.endAt) > now - 12 * 3_600_000),
    [shifts.data, now],
  );

  const act = async (shift: ShiftModel, action: 'check_in' | 'check_out') => {
    try {
      const res = await record(shift, action);
      setMessage(
        res.status === 'queued'
          ? {
              tone: 'warning',
              title: 'Saved — waiting to sync',
              text: 'Your check-in is recorded once you are back online.',
            }
          : { tone: 'success', title: action === 'check_in' ? 'Checked in' : 'Checked out' },
      );
    } catch (e) {
      setMessage({ tone: 'danger', title: 'Not recorded', text: toUserMessage(e) });
    }
  };

  return (
    <Screen title="My shifts" subtitle="Times in IST" onRefresh={shifts.refresh} showBack={showBack}>
      {message ? <Banner tone={message.tone} title={message.title} message={message.text} /> : null}
      <ResourceView
        resource={{ ...shifts, data: shifts.data === undefined ? undefined : upcoming }}
        isEmpty={(l) => l.length === 0}
        empty={{ icon: 'time-outline', title: 'No upcoming shifts', message: 'Your team lead schedules shifts.' }}
      >
        {(list) =>
          list.map((s) => {
            const a = byShift.get(s.id) ?? null;
            return (
              <ShiftCard key={s.id} shift={s} attendance={a}>
                {s.status === 'scheduled' && !a ? (
                  <Button label="Check in" icon="log-in-outline" onPress={() => act(s, 'check_in')} />
                ) : null}
                {a?.status === 'checked_in' ? (
                  <Button
                    label="Check out"
                    variant="secondary"
                    icon="log-out-outline"
                    onPress={() => act(s, 'check_out')}
                  />
                ) : null}
              </ShiftCard>
            );
          })
        }
      </ResourceView>
    </Screen>
  );
}
