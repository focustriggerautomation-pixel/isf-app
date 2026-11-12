import { ResourceView } from '@/components/ui';
import { useAssistanceRequests } from '../hooks/useAssistance';
import type { AssistanceScope } from '../models';
import { AssistanceCard } from './AssistanceCard';

export function AssistanceList({
  scope,
  teamId,
  openOnly = false,
}: {
  scope: AssistanceScope;
  teamId?: string;
  openOnly?: boolean;
}) {
  const requests = useAssistanceRequests(scope, teamId);
  return (
    <ResourceView
      resource={requests}
      isEmpty={(r) => r.filter((x) => !openOnly || !['resolved', 'cancelled'].includes(x.status)).length === 0}
      empty={{ icon: 'help-buoy-outline', title: 'No requests', message: 'New help requests will appear here.' }}
    >
      {(list) =>
        list
          .filter((x) => !openOnly || !['resolved', 'cancelled'].includes(x.status))
          .map((r) => <AssistanceCard key={r.id} request={r} />)
      }
    </ResourceView>
  );
}
