import { EscalationsScreen } from '@/features/assistance';
import { BlockedTasksSection } from '@/features/tasks';

export default function Escalations() {
  return (
    <EscalationsScreen>
      <BlockedTasksSection />
    </EscalationsScreen>
  );
}
