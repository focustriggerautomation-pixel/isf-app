import { useRouter, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ROLE_LABELS } from '@isf/shared';
import { useSession } from '@/features/auth';
import { ROLE_GROUP } from '@/navigation/roles';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  ChipGroup,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
  confirmAction,
} from '@/components/ui';
import { useEventInfo } from '@/features/schedule';
import { toUserMessage } from '@/lib/errors';
import { formatDate, formatDateTime, formatTimeRange } from '@/lib/time';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';
import { importProgramme } from '../programme/importProgramme';
import { HelpdeskContentTools } from './HelpdeskContentTools';
import {
  useAdminAnnouncements,
  useAdminFaqs,
  useAdminHelpdeskItems,
  useAdminSessions,
  useAdminSpeakers,
  useAdminVenues,
  useAnnouncementDrafts,
  useSessionDrafts,
} from '../hooks/useContent';

type Section = 'schedule' | 'speakers' | 'announcements' | 'venues' | 'faqs' | 'info' | 'helpdesk';
type Feedback = { tone: 'success' | 'danger'; text: string } | null;
type Withdraw = { kind: 'session' | 'announcement' | 'helpdeskItem'; id: string; title: string } | null;

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'schedule', label: 'Schedule' },
  { value: 'speakers', label: 'Speakers' },
  { value: 'announcements', label: 'Announcements' },
  { value: 'venues', label: 'Venues' },
  { value: 'faqs', label: 'FAQs' },
  { value: 'info', label: 'Event info' },
  { value: 'helpdesk', label: 'AI Help Desk' },
];

function Row({ children }: { children: ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>;
}

function ScheduleSection({
  onFeedback,
  onWithdraw,
}: {
  onFeedback: (f: Feedback) => void;
  onWithdraw: (w: Withdraw) => void;
}) {
  const router = useRouter();
  const { uid } = useSession();
  const drafts = useSessionDrafts();
  const sessions = useAdminSessions();
  const venues = useAdminVenues();
  const [busy, setBusy] = useState<string | null>(null);

  /** The website programme (owner decision D2), as hidden venues and drafts. Never overwrites anything. */
  const addProgramme = async () => {
    const ok = await confirmAction(
      'Add the website programme as drafts?',
      'Adds the startupjathara.com programme as session drafts and hidden venues. Anything that already exists is left as it is. Nothing is published.',
      'Add drafts',
    );
    if (!ok) return;
    setBusy('programme');
    try {
      // What exists is read from the server now, not from the lists on screen (they refresh every minute),
      // and drafts are create-only, so a second tap or a second admin never overwrites anything.
      const r = await importProgramme({
        existingIds: () => repo.existingProgrammeIds(),
        saveVenue: (id, input) => repo.saveVenue(id, input),
        saveSessionDraft: (id, input) => repo.createSessionDraft(id, input, uid),
      });
      onFeedback({
        tone: 'success',
        text: `Added ${r.draftsAdded} drafts and ${r.venuesAdded} venues. ${r.skipped} already existed and were left as they were.`,
      });
    } catch (e) {
      onFeedback({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const publish = async (id: string, title: string) => {
    const ok = await confirmAction(
      'Publish this session?',
      `"${title}" becomes visible to everyone. If its time or venue changed, all users are notified.`,
      'Publish',
    );
    if (!ok) return;
    setBusy(id);
    try {
      const res = await repo.publishSession(id);
      onFeedback({ tone: 'success', text: `Published (version ${res.version}).` });
    } catch (e) {
      onFeedback({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const discard = async (id: string) => {
    if (
      !(await confirmAction('Discard this draft?', 'The published version (if any) is not affected.', 'Discard', true))
    )
      return;
    try {
      await repo.discardDraft('sessionDrafts', id);
    } catch (e) {
      onFeedback({ tone: 'danger', text: toUserMessage(e) });
    }
  };

  return (
    <>
      <Button
        label="New session"
        icon="add-circle-outline"
        onPress={() => router.push('/(admin)/session-form' as Href)}
      />
      <Button
        label="Add website programme as drafts"
        icon="download-outline"
        variant="secondary"
        loading={busy === 'programme'}
        disabled={drafts.data === undefined || sessions.data === undefined || venues.data === undefined}
        onPress={addProgramme}
      />
      <SectionHeader title="Drafts (not visible to visitors)" />
      <ResourceView resource={drafts} isEmpty={(l) => l.length === 0} empty={{ title: 'No drafts' }}>
        {(list) =>
          list.map((d) => (
            <Card key={d.id}>
              <Row>
                <Badge label="DRAFT" tone="warning" />
                {d.isTentative ? <Badge label="TENTATIVE" /> : null}
              </Row>
              <AppText variant="heading">{d.title}</AppText>
              <AppText variant="caption" tone="muted">
                {formatDate(d.startAt)} · {formatTimeRange(d.startAt, d.endAt)} IST
              </AppText>
              <Row>
                <Button
                  label="Edit"
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => router.push(`/(admin)/session-form?id=${d.id}` as Href)}
                />
                <Button
                  label="Publish"
                  fullWidth={false}
                  loading={busy === d.id}
                  onPress={() => publish(d.id, d.title)}
                  testID={`publish-session-${d.id}`}
                />
                <Button label="Discard" variant="ghost" fullWidth={false} onPress={() => discard(d.id)} />
              </Row>
            </Card>
          ))
        }
      </ResourceView>
      <SectionHeader title="Published and withdrawn" />
      <ResourceView resource={sessions} isEmpty={(l) => l.length === 0} empty={{ title: 'Nothing published yet' }}>
        {(list) =>
          list.map((s) => (
            <Card key={s.id}>
              <Row>
                <Badge
                  label={s.publicationStatus === 'published' ? 'PUBLISHED' : 'WITHDRAWN'}
                  tone={s.publicationStatus === 'published' ? 'success' : 'neutral'}
                />
                {s.isTentative ? <Badge label="TENTATIVE" /> : null}
                <Badge label={`v${s.version}`} />
              </Row>
              <AppText variant="heading">{s.title}</AppText>
              <AppText variant="caption" tone="muted">
                {formatDate(s.startAt)} · {formatTimeRange(s.startAt, s.endAt)} IST
                {s.venueName ? ` · ${s.venueName}` : ''}
              </AppText>
              <Row>
                <Button
                  label="Edit as draft"
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => router.push(`/(admin)/session-form?id=${s.id}` as Href)}
                />
                {s.publicationStatus === 'published' ? (
                  <Button
                    label="Edit speakers"
                    variant="secondary"
                    fullWidth={false}
                    onPress={() => router.push(`/(admin)/session-speakers?id=${s.id}` as Href)}
                  />
                ) : null}
                {s.publicationStatus === 'published' ? (
                  <Button
                    label="Withdraw"
                    variant="ghost"
                    fullWidth={false}
                    onPress={() => onWithdraw({ kind: 'session', id: s.id, title: s.title })}
                  />
                ) : null}
              </Row>
            </Card>
          ))
        }
      </ResourceView>
    </>
  );
}

function AnnouncementsSection({
  onFeedback,
  onWithdraw,
}: {
  onFeedback: (f: Feedback) => void;
  onWithdraw: (w: Withdraw) => void;
}) {
  const router = useRouter();
  const drafts = useAnnouncementDrafts();
  const published = useAdminAnnouncements();
  const [busy, setBusy] = useState<string | null>(null);

  const publish = async (id: string, important: boolean) => {
    const ok = await confirmAction(
      'Publish this announcement?',
      important
        ? 'It appears in the feed of its audience and is pushed to their phones.'
        : 'It appears in the feed of its audience.',
      'Publish',
    );
    if (!ok) return;
    setBusy(id);
    try {
      await repo.publishAnnouncement(id);
      onFeedback({ tone: 'success', text: 'Announcement published.' });
    } catch (e) {
      onFeedback({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button
        label="New announcement"
        icon="add-circle-outline"
        onPress={() => router.push('/(admin)/announcement-form' as Href)}
      />
      <SectionHeader title="Drafts (not visible to anyone else)" />
      <ResourceView resource={drafts} isEmpty={(l) => l.length === 0} empty={{ title: 'No drafts' }}>
        {(list) =>
          list.map((d) => (
            <Card key={d.id}>
              <Row>
                <Badge label="DRAFT" tone="warning" />
                {d.priority === 'important' ? <Badge label="IMPORTANT" tone="danger" /> : null}
              </Row>
              <AppText variant="heading">{d.title}</AppText>
              <AppText variant="caption" tone="muted">
                For: {d.audienceRoles.map((r) => ROLE_LABELS[r]).join(', ')}
              </AppText>
              <Row>
                <Button
                  label="Edit"
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => router.push(`/(admin)/announcement-form?id=${d.id}` as Href)}
                />
                <Button
                  label="Publish"
                  fullWidth={false}
                  loading={busy === d.id}
                  onPress={() => publish(d.id, d.priority === 'important')}
                />
                <Button
                  label="Discard"
                  variant="ghost"
                  fullWidth={false}
                  onPress={async () => {
                    if (await confirmAction('Discard this draft?', 'It was never published.', 'Discard', true)) {
                      await repo
                        .discardDraft('announcementDrafts', d.id)
                        .catch((e: unknown) => onFeedback({ tone: 'danger', text: toUserMessage(e) }));
                    }
                  }}
                />
              </Row>
            </Card>
          ))
        }
      </ResourceView>
      <SectionHeader title="Published and withdrawn" />
      <ResourceView resource={published} isEmpty={(l) => l.length === 0} empty={{ title: 'Nothing published yet' }}>
        {(list) =>
          [...list].reverse().map((a) => (
            <Card key={a.id}>
              <Row>
                <Badge
                  label={a.publicationStatus === 'published' ? 'PUBLISHED' : 'WITHDRAWN'}
                  tone={a.publicationStatus === 'published' ? 'success' : 'neutral'}
                />
                {a.priority === 'important' ? <Badge label="IMPORTANT" tone="danger" /> : null}
              </Row>
              <AppText variant="heading">{a.title}</AppText>
              <AppText variant="caption" tone="muted">
                {a.publishedAt ? formatDateTime(a.publishedAt) : ''} · For:{' '}
                {a.audienceRoles.map((r) => ROLE_LABELS[r]).join(', ')}
              </AppText>
              <Row>
                <Button
                  label="Edit as draft"
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => router.push(`/(admin)/announcement-form?id=${a.id}` as Href)}
                />
                {a.publicationStatus === 'published' ? (
                  <Button
                    label="Withdraw"
                    variant="ghost"
                    fullWidth={false}
                    onPress={() => onWithdraw({ kind: 'announcement', id: a.id, title: a.title })}
                  />
                ) : null}
              </Row>
            </Card>
          ))
        }
      </ResourceView>
    </>
  );
}

const SPEAKER_BADGE = {
  published: { label: 'PUBLISHED', tone: 'success' },
  draft: { label: 'DRAFT', tone: 'neutral' },
  withdrawn: { label: 'WITHDRAWN', tone: 'neutral' },
} as const;

function SpeakersSection() {
  const router = useRouter();
  const speakers = useAdminSpeakers();
  return (
    <>
      <Button
        label="New speaker"
        icon="add-circle-outline"
        onPress={() => router.push('/(admin)/speaker-form' as Href)}
      />
      <AppText variant="caption" tone="muted">
        Speakers appear on the schedule once they are published and linked to a session (Schedule › Edit speakers).
      </AppText>
      <ResourceView resource={speakers} isEmpty={(l) => l.length === 0} empty={{ title: 'No speakers yet' }}>
        {(list) =>
          list.map((s) => (
            <Card
              key={s.id}
              onPress={() => router.push(`/(admin)/speaker-form?id=${s.id}` as Href)}
              accessibilityLabel={`Edit ${s.name}`}
            >
              <Row>
                <Badge
                  label={SPEAKER_BADGE[s.publicationStatus].label}
                  tone={SPEAKER_BADGE[s.publicationStatus].tone}
                />
                {s.userId ? <Badge label="HAS APP ACCOUNT" tone="info" /> : null}
              </Row>
              <AppText variant="heading">{s.name}</AppText>
              {s.title || s.organisation ? (
                <AppText variant="caption">{[s.title, s.organisation].filter(Boolean).join(', ')}</AppText>
              ) : null}
            </Card>
          ))
        }
      </ResourceView>
    </>
  );
}

function VenuesSection() {
  const router = useRouter();
  const venues = useAdminVenues();
  return (
    <>
      <Button label="New venue" icon="add-circle-outline" onPress={() => router.push('/(admin)/venue-form' as Href)} />
      <AppText variant="caption" tone="muted">
        Publish only verified venues. Unconfirmed venues are shown to visitors as &quot;to be confirmed&quot;.
      </AppText>
      <ResourceView resource={venues} isEmpty={(l) => l.length === 0} empty={{ title: 'No venues yet' }}>
        {(list) =>
          list.map((v) => (
            <Card
              key={v.id}
              onPress={() => router.push(`/(admin)/venue-form?id=${v.id}` as Href)}
              accessibilityLabel={`Edit ${v.name}`}
            >
              <Row>
                <Badge label={v.published ? 'PUBLISHED' : 'HIDDEN'} tone={v.published ? 'success' : 'neutral'} />
                <Badge
                  label={v.isConfirmed ? 'CONFIRMED' : 'TO BE CONFIRMED'}
                  tone={v.isConfirmed ? 'info' : 'warning'}
                />
              </Row>
              <AppText variant="heading">{v.name}</AppText>
              {v.address ? <AppText variant="caption">{v.address}</AppText> : null}
            </Card>
          ))
        }
      </ResourceView>
    </>
  );
}

function FaqsSection() {
  const router = useRouter();
  const group = ROLE_GROUP[useSession().role];
  const faqs = useAdminFaqs();
  return (
    <>
      <Button label="New FAQ" icon="add-circle-outline" onPress={() => router.push(`/${group}/faq-form` as Href)} />
      <ResourceView resource={faqs} isEmpty={(l) => l.length === 0} empty={{ title: 'No FAQs yet' }}>
        {(list) =>
          list.map((f) => (
            <Card
              key={f.id}
              onPress={() => router.push(`/${group}/faq-form?id=${f.id}` as Href)}
              accessibilityLabel={`Edit ${f.question}`}
            >
              <Badge label={f.published ? 'PUBLISHED' : 'HIDDEN'} tone={f.published ? 'success' : 'neutral'} />
              <AppText variant="label">{f.question}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={2}>
                {f.answer}
              </AppText>
            </Card>
          ))
        }
      </ResourceView>
    </>
  );
}

function InfoSection() {
  const router = useRouter();
  const info = useEventInfo();
  return (
    <ResourceView resource={info}>
      {(i) => (
        <Card>
          <AppText variant="heading">{i.name}</AppText>
          <AppText>{i.summary}</AppText>
          <AppText variant="caption" tone="muted">
            Travel: {i.travelInfo ? 'published' : 'not published'} · Accommodation:{' '}
            {i.accommodationInfo ? 'published' : 'not published'} · Helpdesk contacts: {i.helpdeskContacts.length}
          </AppText>
          <Button label="Edit event information" onPress={() => router.push('/(admin)/event-info-form' as Href)} />
        </Card>
      )}
    </ResourceView>
  );
}

const ITEM_KIND_LABELS = {
  answer: 'Answer',
  quick_prompt: 'Quick prompt',
  synonyms: 'Synonyms',
  template: 'Template',
} as const;

const STATUS_TONE = { published: 'success', draft: 'neutral', withdrawn: 'warning' } as const;

/** AI Help Desk items (docs/helpdesk HDP-08) and the pack rebuild (HDP-06, R-01). */
function HelpdeskSection({
  onFeedback,
  onWithdraw,
  onRebuild,
}: {
  onFeedback: (f: Feedback) => void;
  onWithdraw: (w: Withdraw) => void;
  onRebuild: () => void;
}) {
  const router = useRouter();
  const session = useSession();
  const items = useAdminHelpdeskItems();
  return (
    <>
      <AppText variant="caption" tone="muted">
        Answers, quick prompts, synonyms and wording for the AI Help Desk. Every publish here, and every FAQ, schedule,
        venue, announcement or event-info change, builds a new Help Desk pack.
      </AppText>
      <Row>
        <Button
          label="New item"
          icon="add-circle-outline"
          onPress={() => {
            onFeedback(null);
            router.push(`/${ROLE_GROUP[session.role]}/helpdesk-item-form` as Href);
          }}
        />
        <Button label="Rebuild Help Desk pack" variant="secondary" icon="refresh-outline" onPress={onRebuild} />
      </Row>
      <HelpdeskContentTools />
      <ResourceView resource={items} isEmpty={(l) => l.length === 0} empty={{ title: 'No Help Desk items yet' }}>
        {(list) =>
          list.map((i) => (
            <Card
              key={i.id}
              onPress={() => router.push(`/${ROLE_GROUP[session.role]}/helpdesk-item-form?id=${i.id}` as Href)}
              accessibilityLabel={`Edit ${i.intent}`}
            >
              <Row>
                <Badge label={i.status.toUpperCase()} tone={STATUS_TONE[i.status]} />
                <Badge label={ITEM_KIND_LABELS[i.kind]} tone="neutral" />
              </Row>
              <AppText variant="label">{i.intent}</AppText>
              {i.text ? (
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {i.text}
                </AppText>
              ) : null}
              {i.status === 'published' ? (
                <Button
                  label="Withdraw"
                  variant="ghost"
                  onPress={() => onWithdraw({ kind: 'helpdeskItem', id: i.id, title: i.intent })}
                />
              ) : null}
            </Card>
          ))
        }
      </ResourceView>
    </>
  );
}

/** Super Admin: draft and publish event content (§10.5, §15). */
/**
 * Super Admin content. With `only`, the screen a content approver (R-08) uses: FAQs and AI Help Desk
 * answers of the current event.
 */
export function ContentScreen({ only }: { only?: Section[] } = {}) {
  // The event being edited (R-07): Super Admin's working event, by default the current one.
  const editing = useEventInfo();
  const sections = only ? SECTIONS.filter((x) => only.includes(x.value)) : SECTIONS;
  const [section, setSection] = useState<Section>(sections[0]!.value);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [withdraw, setWithdraw] = useState<Withdraw>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [busy, setBusy] = useState(false);

  const confirmRebuild = async (reason: string) => {
    setBusy(true);
    try {
      const r = await repo.rebuildHelpdeskPack(reason);
      setFeedback({
        tone: 'success',
        text: `Help Desk pack version ${r.packVersion} built (${Math.ceil(r.sizeBytes / 1024)} KB). It goes live once the Help Desk validates it.`,
      });
    } catch (e) {
      setFeedback({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(false);
      setRebuilding(false);
    }
  };

  const confirmWithdraw = async (reason: string) => {
    if (!withdraw) return;
    setBusy(true);
    try {
      if (withdraw.kind === 'session') await repo.withdrawSession({ sessionId: withdraw.id, reason });
      else if (withdraw.kind === 'helpdeskItem') await repo.withdrawHelpdeskItem(withdraw.id, reason);
      else await repo.withdrawAnnouncement({ announcementId: withdraw.id, reason });
      setFeedback({ tone: 'success', text: `"${withdraw.title}" withdrawn. It is kept with its history.` });
    } catch (e) {
      setFeedback({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(false);
      setWithdraw(null);
    }
  };

  return (
    <Screen title="Content" subtitle={`Editing ${editing.data?.name ?? 'the current event'} · drafts stay private`}>
      <ChipGroup
        options={sections}
        selected={[section]}
        onToggle={(s) => {
          setSection(s);
          setFeedback(null);
        }}
        accessibilityLabel="Content type"
      />
      {feedback ? (
        <Banner
          tone={feedback.tone}
          title={feedback.tone === 'success' ? 'Done' : 'Not done'}
          message={feedback.text}
        />
      ) : null}
      {section === 'schedule' ? <ScheduleSection onFeedback={setFeedback} onWithdraw={setWithdraw} /> : null}
      {section === 'announcements' ? <AnnouncementsSection onFeedback={setFeedback} onWithdraw={setWithdraw} /> : null}
      {section === 'speakers' ? <SpeakersSection /> : null}
      {section === 'venues' ? <VenuesSection /> : null}
      {section === 'faqs' ? <FaqsSection /> : null}
      {section === 'info' ? <InfoSection /> : null}
      {section === 'helpdesk' ? (
        <HelpdeskSection onFeedback={setFeedback} onWithdraw={setWithdraw} onRebuild={() => setRebuilding(true)} />
      ) : null}
      <ReasonDialog
        visible={withdraw !== null}
        title={`Withdraw "${withdraw?.title ?? ''}"?`}
        message={
          withdraw?.kind === 'session'
            ? 'It disappears from the schedule and everyone is notified of the change.'
            : withdraw?.kind === 'helpdeskItem'
              ? 'The AI Help Desk stops using it once the new pack is active.'
              : 'It disappears from every feed.'
        }
        confirmLabel="Withdraw"
        destructive
        busy={busy}
        onCancel={() => setWithdraw(null)}
        onConfirm={confirmWithdraw}
      />
      <ReasonDialog
        visible={rebuilding}
        title="Rebuild the AI Help Desk pack?"
        message="Builds a new version from everything published now. Nothing changes for users until the Help Desk validates and activates it."
        confirmLabel="Rebuild"
        busy={busy}
        onCancel={() => setRebuilding(false)}
        onConfirm={confirmRebuild}
      />
    </Screen>
  );
}
