import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import {
  TAKEOVER_CLOSE_REASONS,
  TAKEOVER_MAX_OPEN_DAYS,
  type TakeoverCloseReason,
  type TakeoverDetail,
  type TakeoverSummary,
} from '@isf/shared';
import { AppText, Badge, Banner, Button, Card, ChipGroup, EmptyState, Screen, TextField } from '@/components/ui';
import { toAppError } from '@/lib/errors';
import { useTheme } from '@/theme';
import { ROLE_GROUP } from '@/navigation/roles';
import { useSession } from '@/features/auth';
import { takeoverRepository } from '../takeoverRepository';

const REFRESH_MS = 15_000;
const CLOSE_LABELS: Record<TakeoverCloseReason, string> = {
  resolved: 'Resolved',
  no_reply: 'No reply',
  not_needed: 'Not needed',
  other: 'Other',
};
const time = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

/**
 * Load when the screen gains focus and every 15 seconds while it has focus (the conversation is
 * not cached on the device).
 */
function usePolling<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError(toAppError(e).message);
    }
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const run = () =>
        void load().then(
          (d) => live && (setData(d), setError(null)),
          (e: unknown) => live && setError(toAppError(e).message),
        );
      run();
      const timer = setInterval(run, REFRESH_MS);
      return () => {
        live = false;
        clearInterval(timer);
      };
    }, [load]),
  );
  return { data, error, reload };
}

/**
 * WhatsApp conversations handed to staff (AI Help Desk HR-H-04). The queue shows no message text
 * and no phone numbers; a conversation is read only after taking it.
 */
export function TakeoverQueueScreen() {
  const router = useRouter();
  const session = useSession();
  const load = useCallback(() => takeoverRepository.list().then((r) => r.takeovers), []);
  const { data, error, reload } = usePolling(load);
  const open = (t: TakeoverSummary) => router.push(`/${ROLE_GROUP[session.role]}/whatsapp-chat?id=${t.id}` as Href);
  return (
    <Screen
      title="WhatsApp conversations"
      subtitle="People who asked to talk to a person"
      showBack
      testID="takeover-queue"
      onRefresh={() => void reload()}
      refreshing={false}
    >
      {error ? <Banner tone="danger" title={error} /> : null}
      {data && data.length === 0 ? <EmptyState title="No one is waiting" message="New requests appear here." /> : null}
      {(data ?? []).map((t) => (
        <Card key={t.id} onPress={() => open(t)} accessibilityLabel={`Conversation from ${time(t.requestedAt)}`}>
          <Badge
            label={
              t.status === 'requested'
                ? 'Waiting'
                : t.assignedTo === session.uid
                  ? 'With you'
                  : `With ${t.assignedName ?? 'staff'}`
            }
            tone={t.status === 'requested' ? 'warning' : 'info'}
          />
          <AppText>
            Asked {time(t.requestedAt)} · {t.messageCount} message{t.messageCount === 1 ? '' : 's'}
          </AppText>
          <AppText variant="caption" tone="muted">
            Last message {time(t.lastUserAt)}
            {t.replyWindowOpen ? '' : ' · reply window closed'}
          </AppText>
        </Card>
      ))}
    </Screen>
  );
}

export function TakeoverChatScreen() {
  const { spacing } = useTheme();
  const router = useRouter();
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  // Every content read is audited, so the content is fetched again only when the message count changes.
  const last = useRef<TakeoverDetail | null>(null);
  const load = useCallback(async () => {
    const { takeovers } = await takeoverRepository.list();
    const s = takeovers.find((t) => t.id === id) ?? null;
    if (!s || s.assignedTo !== session.uid) {
      last.current = null;
      return { detail: null, summary: s };
    }
    if (!last.current || last.current.messageCount !== s.messageCount) last.current = await takeoverRepository.get(id);
    return { detail: { ...last.current, ...s }, summary: s };
  }, [id, session.uid]);
  const polled = usePolling(load);
  const detail: TakeoverDetail | null = polled.data?.detail ?? null;

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await polled.reload();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const send = () =>
    act(async () => {
      await takeoverRepository.reply({ id, text: text.trim(), operationId: takeoverRepository.newOperationId() });
      setText('');
    });
  const close = (reason: TakeoverCloseReason) =>
    act(async () => {
      await takeoverRepository.close({ id, reason, operationId: takeoverRepository.newOperationId() });
      router.back();
    });

  const s = detail ?? polled.data?.summary ?? null;
  const mine = s?.assignedTo === session.uid && s.status === 'active';
  return (
    <Screen title="WhatsApp conversation" showBack testID="takeover-chat">
      {error || polled.error ? <Banner tone="danger" title={error ?? polled.error!} /> : null}
      {polled.data && !s ? <EmptyState title="Conversation not found" message="It may have been closed." /> : null}
      {s && !mine ? (
        <Card>
          <AppText>
            {s.status === 'requested'
              ? 'This person is waiting. Take the conversation to read it and reply; the automatic help desk then stays silent.'
              : `${s.assignedName ?? 'Another staff member'} has this conversation.`}
          </AppText>
          {s.status === 'requested' ? (
            <Button
              label="Take this conversation"
              onPress={() => void act(() => takeoverRepository.claim(id))}
              loading={busy}
            />
          ) : null}
        </Card>
      ) : null}
      {detail?.messages.map((m) => (
        <View
          key={m.id}
          style={{
            flexDirection: 'row',
            justifyContent: m.direction === 'in' ? 'flex-start' : 'flex-end',
            paddingLeft: m.direction === 'in' ? 0 : spacing.xl,
            paddingRight: m.direction === 'in' ? spacing.xl : 0,
          }}
        >
          <Card tone={m.direction === 'in' ? 'default' : 'highlight'} style={{ flexShrink: 1 }}>
            <AppText selectable>{m.text}</AppText>
            <AppText variant="caption" tone="muted">
              {m.direction === 'in' ? 'Visitor' : (m.staffName ?? 'Staff')} · {time(m.at)}
            </AppText>
          </Card>
        </View>
      ))}
      {mine ? (
        <>
          {s.replyWindowOpen ? (
            <>
              <TextField
                label="Reply"
                value={text}
                onChangeText={setText}
                multiline
                maxLength={1000}
                hint="Sent on WhatsApp as the help desk."
              />
              <Button
                label="Send reply"
                icon="send-outline"
                onPress={() => void send()}
                loading={busy}
                disabled={!text.trim()}
              />
            </>
          ) : (
            <Banner
              tone="warning"
              title="Reply window closed"
              message="WhatsApp allows replies only within 24 hours of the person's last message."
            />
          )}
          {closing ? (
            <ChipGroup
              accessibilityLabel="Why are you closing this conversation?"
              options={TAKEOVER_CLOSE_REASONS.map((r) => ({ value: r, label: CLOSE_LABELS[r] }))}
              selected={[]}
              onToggle={(r) => void close(r)}
            />
          ) : (
            <Button label="Close conversation" variant="secondary" onPress={() => setClosing(true)} disabled={busy} />
          )}
          <AppText variant="caption" tone="muted">
            Closing hands the person back to the automatic help desk. The conversation is deleted within 24 hours. If it
            is never closed, it is closed and deleted {TAKEOVER_MAX_OPEN_DAYS} days after the person asked.
          </AppText>
        </>
      ) : null}
    </Screen>
  );
}
