import { Screen, SectionHeader } from '@/components/ui';
import { AssistanceList, RequestHelpCard } from '@/features/assistance';

/** Desk: the helpdesk queue (visitors without a volunteer) and incident reporting. */
export function HelpdeskScreen() {
  return (
    <Screen title="Helpdesk">
      <SectionHeader title="Open requests" subtitle="Visitors without an assigned volunteer" />
      <AssistanceList scope="helpdesk" openOnly />
      <RequestHelpCard kinds={['incident', 'assistance']} />
    </Screen>
  );
}
