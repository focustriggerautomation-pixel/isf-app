import { useRouter, type Href } from 'expo-router';
import { ListRow, Screen, SectionHeader } from '@/components/ui';
import { AssistanceList } from './AssistanceList';
import { RequestHelpCard } from './RequestHelpCard';

/** Visitor help tab: request assistance, follow requests, FAQs (§3.1). */
export function HelpScreen() {
  const router = useRouter();
  return (
    <Screen title="Help" subtitle="Your volunteer or the helpdesk will respond">
      <ListRow
        title="Ask the AI help desk"
        subtitle="Instant answers about the event"
        icon="chatbubbles-outline"
        onPress={() => router.push('/(visitor)/ask' as Href)}
      />
      <RequestHelpCard />
      <SectionHeader title="My requests" />
      <AssistanceList scope="mine" />
      <ListRow
        title="Venues, helpdesk & FAQs"
        icon="information-circle-outline"
        onPress={() => router.push('/(visitor)/info' as Href)}
      />
    </Screen>
  );
}
