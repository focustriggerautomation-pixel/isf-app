import { Linking } from 'react-native';
import { AppText, Button, Card, ResourceView, Screen, SectionHeader } from '@/components/ui';
import { AssistanceList } from '@/features/assistance';
import { useMyVisitors } from '../hooks/useAssignments';

/** Volunteer: visitors assigned to me and their help requests (§3.2). */
export function MyVisitorsScreen() {
  const visitors = useMyVisitors();
  return (
    <Screen title="My visitors" onRefresh={visitors.refresh}>
      <ResourceView
        resource={visitors}
        isEmpty={(v) => v.length === 0}
        empty={{
          icon: 'people-outline',
          title: 'No visitors assigned',
          message: 'Visitors assigned to you will appear here.',
        }}
      >
        {(list) =>
          list.map((a) => (
            <Card key={a.id}>
              <AppText variant="heading">{a.visitorName}</AppText>
              {a.visitorContactPhone ? (
                <Button
                  label="Call visitor"
                  icon="call-outline"
                  variant="secondary"
                  onPress={() => Linking.openURL(`tel:${a.visitorContactPhone}`)}
                />
              ) : null}
            </Card>
          ))
        }
      </ResourceView>
      <SectionHeader title="Help requests" subtitle="From your visitors" />
      <AssistanceList scope="assigned" />
    </Screen>
  );
}
