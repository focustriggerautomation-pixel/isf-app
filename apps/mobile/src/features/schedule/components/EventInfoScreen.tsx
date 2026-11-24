import { Linking, View } from 'react-native';
import { useState } from 'react';
import { AppText, Badge, Button, Card, KeyValue, ResourceView, Screen, SectionHeader } from '@/components/ui';
import { formatDate } from '@/lib/time';
import { useTheme } from '@/theme';
import { useEventInfo, useFaqs, useVenues } from '../hooks/useEventContent';
import type { FaqModel } from '../models';

function FaqItem({ faq }: { faq: FaqModel }) {
  const [open, setOpen] = useState(false);
  return (
    <Card
      onPress={() => setOpen((o) => !o)}
      accessibilityLabel={faq.question}
      accessibilityHint={open ? 'Hides answer' : 'Shows answer'}
    >
      <AppText variant="bodyStrong">{faq.question}</AppText>
      {open ? <AppText>{faq.answer}</AppText> : null}
    </Card>
  );
}

const day = (key: string) => formatDate(`${key}T06:30:00Z`);

/** Event details, helpdesk contacts, venues and FAQs (shared by every role). */
export function EventInfoScreen({ showBack = false }: { showBack?: boolean }) {
  const { spacing } = useTheme();
  const info = useEventInfo();
  const venues = useVenues();
  const faqs = useFaqs();

  return (
    <Screen title="Event information" showBack={showBack} testID="event-info-screen">
      <ResourceView resource={info}>
        {(e) => (
          <View style={{ gap: spacing.md }}>
            <Card tone="hero">
              <AppText variant="title">{e.name}</AppText>
              <KeyValue label="Organiser" value={e.organiser} />
              <KeyValue label="Host" value={e.host} />
              {/* Only a day before the main event has its own line (the final agenda starts on Day 1). */}
              {e.welcomeDinnerDate && e.welcomeDinnerDate < e.startDate ? (
                <KeyValue label={e.preEventLabel ?? 'Before the main event'} value={day(e.welcomeDinnerDate)} />
              ) : null}
              <KeyValue label="Main event" value={`${day(e.startDate)} – ${day(e.endDate)}`} />
              <AppText tone="muted">{e.summary}</AppText>
            </Card>
            {e.travelInfo ? (
              <Card>
                <AppText variant="bodyStrong">Travel</AppText>
                <AppText>{e.travelInfo}</AppText>
              </Card>
            ) : null}
            {e.accommodationInfo ? (
              <Card>
                <AppText variant="bodyStrong">Accommodation</AppText>
                <AppText>{e.accommodationInfo}</AppText>
              </Card>
            ) : null}
            <SectionHeader title="Helpdesk" />
            {e.helpdeskContacts.length === 0 ? (
              <AppText tone="muted">Helpdesk contacts will be published before the event.</AppText>
            ) : (
              e.helpdeskContacts.map((c) => (
                <Card key={c.label}>
                  <AppText variant="bodyStrong">{c.label}</AppText>
                  {c.phone ? (
                    <Button
                      label={`Call ${c.phone}`}
                      variant="secondary"
                      icon="call-outline"
                      onPress={() => Linking.openURL(`tel:${c.phone}`)}
                    />
                  ) : null}
                  {c.email ? <AppText tone="muted">{c.email}</AppText> : null}
                </Card>
              ))
            )}
          </View>
        )}
      </ResourceView>

      <SectionHeader title="Venues" />
      <ResourceView
        resource={venues}
        isEmpty={(v) => v.length === 0}
        empty={{ icon: 'location-outline', title: 'Venues not published yet' }}
      >
        {(list) =>
          list.map((v) => (
            <Card key={v.id}>
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                <AppText variant="bodyStrong">{v.name}</AppText>
                {!v.isConfirmed ? <Badge label="TO BE CONFIRMED" tone="warning" /> : null}
              </View>
              {[v.building, v.room].filter(Boolean).length ? (
                <AppText tone="muted">{[v.building, v.room].filter(Boolean).join(' · ')}</AppText>
              ) : null}
              {v.address ? <AppText tone="muted">{v.address}</AppText> : null}
              {v.accessibilityNotes ? <AppText variant="caption">Accessibility: {v.accessibilityNotes}</AppText> : null}
            </Card>
          ))
        }
      </ResourceView>

      <SectionHeader title="Frequently asked questions" />
      <ResourceView
        resource={faqs}
        isEmpty={(f) => f.length === 0}
        empty={{ icon: 'help-circle-outline', title: 'No FAQs yet' }}
      >
        {(list) => list.map((f) => <FaqItem key={f.id} faq={f} />)}
      </ResourceView>
    </Screen>
  );
}
