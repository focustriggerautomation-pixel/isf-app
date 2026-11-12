import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { AppText, Banner, Button, Card, ChipGroup, Screen, TextField } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { JathaMascot, type JathaState } from '@/components/mascot';
import { SKY, useTheme } from '@/theme';
import { useEventInfo } from '@/features/schedule/hooks/useEventContent';
import { FEEDBACK_REASONS, type FeedbackReason, type HelpdeskAction, type HelpdeskReply } from '../models';
import { helpdeskRepository } from '../repository';
import { FallbackCard, useHelpdeskFallback } from '../fallback';

/** How long a debounced keystroke keeps Jatha "listening" before it settles back to idle (ms). */
const TYPING_IDLE_MS = 1200;
/** How long Jatha shows "success" after a reply lands before it settles back to idle (ms). */
const SUCCESS_FLASH_MS = 900;

/** Status line under the mascot, per `JathaState` (real app: idle/listening/thinking/success only). */
const MASCOT_STATUS_LABEL: Record<JathaState, string> = {
  idle: 'Jatha · online',
  listening: 'Jatha is listening',
  thinking: 'Jatha is thinking',
  answering: 'Jatha · online',
  success: 'Got it',
};

interface Turn {
  id: number;
  question: string | null;
  reply: HelpdeskReply;
}

const asOf = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

/**
 * Whether a reply is a genuine helpful answer the mascot may celebrate with the "success" flash
 * (HDP-09 Review Focus: never fabricate a state that doesn't match reality). An allowlist, not a
 * denylist: `outcome` is an untyped string (`models.ts`), so only celebrating the one outcome
 * that already means "answered" elsewhere in this file (the feedback buttons' own check) stays
 * correct as the backend adds new outcomes later, instead of needing this list updated too.
 * Never true for a reply carrying safety/emergency routing guidance, even if `outcome` is
 * `'answer'` — a user would not expect Jatha to celebrate an emergency message.
 */
const isCelebratoryReply = (reply: HelpdeskReply): boolean => reply.outcome === 'answer' && !reply.safety;

/**
 * AI Help Desk chat in the app (HDP-09 section 2, HDP-12): typed questions and quick prompts,
 * choices, the safety block first, "as of" labels, fixed-reason feedback, and a help request
 * that shows exactly what will be sent before it is sent (A-04).
 */
export function AskScreen() {
  const { colors, shadows, spacing } = useTheme();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [misses, setMisses] = useState(0);
  const [handover, setHandover] = useState<{ description: string; preview: string | null; operationId: string } | null>(
    null,
  );
  // Jatha's live state (HDP-09 mascot wiring): "listening" while the user types, flashed to
  // "success" right after a reply lands, both self-clearing on their own timer.
  const [typing, setTyping] = useState(false);
  const [justAnswered, setJustAnswered] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  // Guards state updates in `send`'s resolution against a reply landing after unmount (a reply
  // can still be in flight when the screen unmounts); flipped false in the cleanup below.
  const mounted = useRef(true);
  // The event the user sees (R-07); the chat starts once it is known.
  const eventId = useEventInfo().data?.id ?? null;

  // Both timers are unmount-safety only: their setState calls are otherwise harmless no-ops,
  // but a timer firing after unmount would still warn/leak, so clear whatever is pending.
  useEffect(
    () => () => {
      mounted.current = false;
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (successTimer.current) clearTimeout(successTimer.current);
    },
    [],
  );

  const send = useCallback(
    async (action: HelpdeskAction, question: string | null) => {
      if (!eventId) throw new Error('event not loaded');
      setBusy(true);
      try {
        const reply = await helpdeskRepository.send(action, eventId);
        // The screen may have unmounted while this reply was in flight: skip every state update
        // below (including scheduling a new success timer, which the cleanup above would no
        // longer be around to clear).
        if (mounted.current) {
          if (action.type === 'ask' || action.type === 'choose') {
            setMisses((m) => (reply.outcome === 'not_found' ? m + 1 : 0));
          }
          setTurns((t) => [...t, { id: ++seq.current, question, reply }]);
          // Flash "success" only for a genuine helpful answer (see `isCelebratoryReply`): cleared
          // first so a second reply arriving before the first flash ends can't have the first
          // timer later stomp the second's justAnswered back to false.
          if (isCelebratoryReply(reply)) {
            if (successTimer.current) clearTimeout(successTimer.current);
            setJustAnswered(true);
            successTimer.current = setTimeout(() => setJustAnswered(false), SUCCESS_FLASH_MS);
          }
        }
        return reply;
      } finally {
        setBusy(false);
      }
    },
    [eventId],
  );

  useEffect(() => {
    if (!eventId) return;
    let live = true;
    void helpdeskRepository.send({ type: 'start' }, eventId).then((reply) => {
      if (live) setTurns((t) => [{ id: ++seq.current, question: null, reply }, ...t]);
    });
    return () => {
      live = false;
    };
  }, [eventId]);

  const handleChangeText = (text: string) => {
    setMessage(text);
    setTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), TYPING_IDLE_MS);
  };

  const ask = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setMessage('');
    // The question is sent, not still being typed: stop "listening" now rather than waiting out
    // the debounce timer, so Jatha goes straight from thinking to success without a detour back
    // through listening once the success flash ends.
    if (typingTimer.current) clearTimeout(typingTimer.current);
    setTyping(false);
    void send({ type: 'ask', message: q, misses }, q);
  };

  const preview = async () => {
    if (!handover) return;
    const reply = await send({ type: 'handover', description: handover.description, confirm: false }, null);
    setHandover((h) => (h ? { ...h, preview: reply.handoverText } : h));
  };
  const confirmHandover = async () => {
    if (!handover?.preview) return;
    await send(
      { type: 'handover', description: handover.preview, confirm: true, operationId: handover.operationId },
      null,
    );
    setHandover(null);
  };

  const last = turns.at(-1)?.reply;
  const fallback = useHelpdeskFallback();
  // Real Jatha only ever shows idle/listening/thinking/success: there is no real signal for a
  // reply "currently being narrated" distinct from success/idle, so "answering" is never derived
  // here (it stays implemented in JathaMascot for the static onboarding poses only).
  const mascotState: JathaState = busy ? 'thinking' : justAnswered ? 'success' : typing ? 'listening' : 'idle';
  const suggestions = last ? last.suggestions : [];
  const canHandover = !!last?.handover.available && !handover;
  return (
    <Screen
      testID="ask-screen"
      banner={
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.lg,
            paddingBottom: spacing.sm,
          }}
        >
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </PressableScale>
          <JathaMascot state={mascotState} size={48} testID={`jatha-mascot-${mascotState}`} />
          <View style={{ flex: 1 }}>
            <AppText variant="person" accessibilityRole="header">
              Ask the help desk
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: SKY.mint }} />
              <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">
                {MASCOT_STATUS_LABEL[mascotState]}
              </AppText>
            </View>
          </View>
        </View>
      }
      footer={
        <View style={{ gap: spacing.sm }}>
          {suggestions.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {suggestions.map((o) => (
                <Pill key={o.id} label={o.label} disabled={busy} onPress={() => ask(o.label)} />
              ))}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TextInput
              accessibilityLabel="Your question"
              placeholder="Your question"
              placeholderTextColor={colors.textMuted}
              value={message}
              onChangeText={handleChangeText}
              maxLength={1000}
              onSubmitEditing={() => ask(message)}
              returnKeyType="send"
              style={{
                flex: 1,
                minHeight: 50,
                paddingHorizontal: 20,
                borderRadius: 25,
                borderWidth: 1,
                borderColor: colors.outline,
                backgroundColor: colors.surface,
                color: colors.text,
                fontFamily: 'Inter_400Regular',
                fontSize: 16,
              }}
            />
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !message.trim() || busy, busy }}
              disabled={!message.trim() || busy}
              onPress={() => ask(message)}
              scaleTo={0.94}
              style={{
                width: 50,
                height: 50,
                borderRadius: 25,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.cta,
                opacity: !message.trim() || busy ? 0.6 : 1,
                boxShadow: shadows.cta,
              }}
            >
              {busy ? (
                <ActivityIndicator color={colors.onCta} />
              ) : (
                <Ionicons name="paper-plane-outline" size={20} color={colors.onCta} />
              )}
            </PressableScale>
          </View>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}
          >
            <AppText variant="caption" tone="muted" style={{ flex: 1, fontSize: 12 }}>
              Do not include passwords or codes.
            </AppText>
            {canHandover ? (
              <PressableScale
                accessibilityRole="button"
                onPress={() =>
                  setHandover({ description: '', preview: null, operationId: helpdeskRepository.newOperationId() })
                }
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
              >
                <Ionicons name="person-outline" size={16} color={colors.primary} />
                <AppText
                  variant="label"
                  style={{
                    color: colors.primary,
                    fontFamily: last?.handover.suggested ? 'Inter_700Bold' : 'Inter_600SemiBold',
                  }}
                >
                  Ask a person instead
                </AppText>
              </PressableScale>
            ) : null}
          </View>
        </View>
      }
    >
      {turns.map((t) => (
        <ReplyCard key={t.id} turn={t} busy={busy} misses={misses} onSend={send} />
      ))}
      {/* The help desk could not answer: the static fallback (HD-20, R-15). */}
      {last?.outcome === 'error' ? <FallbackCard fallback={fallback} /> : null}
      {handover ? (
        <Card testID="handover-card">
          <AppText variant="heading">Request help from the help desk</AppText>
          {handover.preview === null ? (
            <>
              <TextField
                label="What do you need help with?"
                hint="Do not include passwords or codes."
                value={handover.description}
                onChangeText={(description) => setHandover((h) => (h ? { ...h, description } : h))}
                multiline
                maxLength={1000}
              />
              <Button
                label="Review before sending"
                onPress={() => void preview()}
                loading={busy}
                disabled={handover.description.trim().length < 5}
              />
            </>
          ) : (
            <>
              <AppText variant="label">This exact text will be sent:</AppText>
              <AppText testID="handover-preview">{handover.preview}</AppText>
              <Button label="Send request" icon="send-outline" onPress={() => void confirmHandover()} loading={busy} />
            </>
          )}
          <Button label="Cancel" variant="ghost" onPress={() => setHandover(null)} />
        </Card>
      ) : null}
    </Screen>
  );
}

/** An outlined chip (canvas suggestions and choices). */
function Pill({
  label,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 40,
        paddingHorizontal: 16,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.outline,
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        opacity: disabled ? 0.6 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={15} color={colors.text} /> : null}
      <AppText variant="label" style={{ fontSize: 13.5 }}>
        {label}
      </AppText>
    </PressableScale>
  );
}

function ReplyCard({
  turn,
  busy,
  misses,
  onSend,
}: {
  turn: Turn;
  busy: boolean;
  misses: number;
  onSend: (action: HelpdeskAction, question: string | null) => Promise<HelpdeskReply>;
}) {
  const { colors, radii, spacing } = useTheme();
  const { reply, question } = turn;
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const report = async (reason: FeedbackReason) => {
    if (!reply.answerId) return;
    await onSend({ type: 'feedback', answerId: reply.answerId, reason }, null);
    setReporting(false);
    setReported(true);
  };
  if (reply.outcome === 'feedback_recorded') return null;
  return (
    <View style={{ gap: spacing.sm }}>
      {question ? (
        <View
          style={{
            alignSelf: 'flex-end',
            maxWidth: '82%',
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: 20,
            borderBottomRightRadius: 6,
            backgroundColor: SKY.forest,
          }}
        >
          <AppText style={{ color: SKY.ivory }}>{question}</AppText>
        </View>
      ) : null}
      {reply.safety ? (
        <Banner
          tone="danger"
          title={reply.safety.route ?? 'Get help now'}
          message={[
            reply.safety.guidance,
            ...reply.safety.contacts.map((c) => [c.label, c.phone, c.email].filter(Boolean).join(' ')),
          ]
            .filter(Boolean)
            .join('\n')}
        />
      ) : null}
      <View
        style={{
          alignSelf: 'flex-start',
          maxWidth: '92%',
          padding: spacing.lg,
          gap: spacing.sm,
          borderRadius: radii.lg,
          borderBottomLeftRadius: 6,
          borderWidth: 1,
          borderColor: reply.outcome === 'error' ? colors.warning : colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <JathaMascot state="idle" size={20} />
          <AppText variant="label" style={{ color: colors.primary, fontSize: 13 }}>
            Jatha
          </AppText>
        </View>
        <AppText>{reply.text}</AppText>
        {reply.source?.asOf ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              alignSelf: 'flex-start',
              paddingHorizontal: 10,
              height: 28,
              borderRadius: 8,
              backgroundColor: colors.surfaceAlt,
            }}
          >
            <Ionicons name="document-text-outline" size={14} color={colors.textMuted} />
            <AppText variant="caption" tone="muted">
              As of {asOf(reply.source.asOf)}
            </AppText>
          </View>
        ) : null}
        {reply.secretWarning ? <Banner tone="warning" title={reply.secretWarning} /> : null}
        {reply.outcome === 'error' ? (
          <AppText variant="caption" tone="muted" selectable>
            Reference: {reply.traceId}
          </AppText>
        ) : null}
        {reply.choices.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {reply.choices.map((c) => (
              <Pill
                key={c.id}
                label={c.label}
                disabled={busy}
                onPress={() => void onSend({ type: 'choose', answerId: c.id, misses }, c.label)}
              />
            ))}
          </View>
        ) : null}
        {reply.outcome === 'answer' && reply.answerId && !reported ? (
          reporting ? (
            <ChipGroup
              accessibilityLabel="What is wrong with this answer?"
              options={FEEDBACK_REASONS}
              selected={[]}
              onToggle={(r) => void report(r)}
            />
          ) : (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Report a problem with this answer"
              onPress={() => setReporting(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                alignSelf: 'flex-start',
                minHeight: 40,
                paddingHorizontal: 14,
                borderRadius: 20,
                backgroundColor: colors.surfaceAlt,
              }}
            >
              <Ionicons name="thumbs-down-outline" size={15} color={colors.text} />
              <AppText variant="label" style={{ fontSize: 13.5 }}>
                Not right
              </AppText>
            </PressableScale>
          )
        ) : null}
        {reported ? (
          <AppText variant="caption" tone="muted">
            Thank you. We will check this answer.
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
