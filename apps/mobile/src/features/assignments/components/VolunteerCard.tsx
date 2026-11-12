import { Linking } from 'react-native';
import { PersonRow } from '@/components/home';
import { Button, ResourceView } from '@/components/ui';
import { useMyVolunteer } from '../hooks/useAssignments';

/**
 * Visitor home: "Give every visitor an identifiable assigned volunteer" (§1.1). Canvas: one row,
 * the volunteer's initials, "Your volunteer / Priya Das will guide you" and a Call button.
 */
export function VolunteerCard() {
  const assignment = useMyVolunteer();
  return (
    <ResourceView resource={assignment}>
      {(list) => {
        const a = list[0];
        if (!a) {
          return (
            <PersonRow
              name="Not assigned yet"
              caption="Your volunteer is assigned after approval. The helpdesk can help meanwhile."
              tint="mint"
            />
          );
        }
        const first = a.volunteerName.split(' ')[0] ?? a.volunteerName;
        return (
          <PersonRow
            name={`${a.volunteerName} will guide you`}
            caption="Your volunteer"
            action={
              a.volunteerContactPhone ? (
                <Button
                  label={`Call ${first}`}
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => Linking.openURL(`tel:${a.volunteerContactPhone}`)}
                  style={{ minHeight: 44, paddingHorizontal: 14 }}
                />
              ) : undefined
            }
          />
        );
      }}
    </ResourceView>
  );
}
