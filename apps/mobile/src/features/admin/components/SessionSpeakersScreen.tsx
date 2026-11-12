import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SPEAKER_ROLE_LABELS, SPEAKER_ROLES, type SpeakerRole } from '@isf/shared';
import { AppText, Button, Card, FormScreen, LoadingState } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';
import { useAdminSessions, useAdminSpeakers, useSessionSpeakerLinks } from '../hooks/useContent';
import type { AdminSpeakerModel } from '../models';

type Choice = { speakerId: string; role: SpeakerRole };

/** Choose who speaks in a published session, and in what order (the order they are picked in). */
export function SessionSpeakersScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const sessions = useAdminSessions();
  const speakers = useAdminSpeakers();
  const links = useSessionSpeakerLinks();
  if (!id || sessions.data === undefined || speakers.data === undefined || links.data === undefined) {
    return <LoadingState />;
  }
  const initial = links.data
    .filter((l) => l.sessionId === id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((l) => ({ speakerId: l.speakerId, role: l.role }));
  const title = sessions.data.find((s) => s.id === id)?.title ?? 'Session';
  return (
    <SessionSpeakers
      key={id}
      sessionId={id}
      title={title}
      speakers={speakers.data.filter((s) => s.publicationStatus !== 'withdrawn')}
      initial={initial}
    />
  );
}

function SessionSpeakers({
  sessionId,
  title,
  speakers,
  initial,
}: {
  sessionId: string;
  title: string;
  speakers: AdminSpeakerModel[];
  initial: Choice[];
}) {
  const router = useRouter();
  const { colors, spacing, radii } = useTheme();
  const [picks, setPicks] = useState<Choice[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = (speakerId: string, role: SpeakerRole | null) =>
    setPicks((list) => {
      if (role === null) return list.filter((p) => p.speakerId !== speakerId);
      return list.some((p) => p.speakerId === speakerId)
        ? list.map((p) => (p.speakerId === speakerId ? { speakerId, role } : p))
        : [...list, { speakerId, role }];
    });

  const save = async () => {
    setBusy(true);
    try {
      await repo.setSessionSpeakers(
        sessionId,
        picks.map((p, i) => ({ speakerId: p.speakerId, role: p.role, sortOrder: i })),
      );
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title="Session speakers" error={error}>
      <AppText variant="heading">{title}</AppText>
      <AppText variant="caption" tone="muted">
        Speakers are listed in the order you pick them. Draft speakers stay hidden from visitors until published.
      </AppText>
      {speakers.length === 0 ? (
        <AppText tone="muted">No speakers yet. Add them under Content › Speakers.</AppText>
      ) : null}
      {speakers.map((s) => {
        const pick = picks.find((p) => p.speakerId === s.id);
        const position = pick ? picks.indexOf(pick) + 1 : null;
        return (
          <Card key={s.id}>
            <AppText variant="bodyStrong">
              {position ? `${position}. ` : ''}
              {s.name}
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {[null, ...SPEAKER_ROLES].map((role) => {
                const on = (pick?.role ?? null) === role;
                const label = role ? SPEAKER_ROLE_LABELS[role] : 'Not in this session';
                return (
                  <Pressable
                    key={role ?? 'none'}
                    onPress={() => choose(s.id, role)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${s.name}: ${label}`}
                    style={{
                      minHeight: 44,
                      justifyContent: 'center',
                      paddingHorizontal: spacing.md,
                      borderRadius: radii.pill,
                      borderWidth: 1,
                      borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.primary : 'transparent',
                    }}
                  >
                    <AppText style={{ color: on ? colors.onPrimary : colors.text }}>{label}</AppText>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        );
      })}
      <Button label="Save speakers" onPress={save} loading={busy} />
    </FormScreen>
  );
}
