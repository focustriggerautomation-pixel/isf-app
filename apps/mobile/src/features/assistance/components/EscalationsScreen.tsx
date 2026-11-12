import type { ReactNode } from 'react';
import { Screen, SectionHeader } from '@/components/ui';
import { AssistanceList } from './AssistanceList';

/** Faculty: issues escalated to me (tasks added with the workforce phase). */
export function EscalationsScreen({ children }: { children?: ReactNode }) {
  return (
    <Screen title="Escalations">
      {children}
      <SectionHeader title="Escalated requests" subtitle="Assistance and incidents escalated to you" />
      <AssistanceList scope="escalated" openOnly />
    </Screen>
  );
}
