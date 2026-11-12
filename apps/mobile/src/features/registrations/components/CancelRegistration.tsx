import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Button, ReasonDialog, notify } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import type { RegistrationModel } from '../models';
import { registrationsRepository } from '../repository';

/** Low-key "Cancel registration" at the foot of the registration screen, with a confirmation. */
export function CancelRegistration({ registration: r }: { registration: RegistrationModel }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (r.status === 'cancelled' || r.status === 'rejected' || r.checkInStatus === 'checked_in') return null;
  return (
    <>
      <Button
        label="Cancel my registration"
        variant="ghost"
        icon="close-circle-outline"
        onPress={() => setOpen(true)}
      />
      <ReasonDialog
        visible={open}
        title="Cancel your registration?"
        message="You will lose your place. This cannot be undone from the app."
        confirmLabel="Cancel registration"
        destructive
        required={false}
        busy={busy}
        onCancel={() => setOpen(false)}
        onConfirm={async (reason) => {
          setBusy(true);
          try {
            await registrationsRepository.changeStatus({
              registrationId: r.id,
              toStatus: 'cancelled',
              reason: reason || undefined,
              expectedVersion: r.version,
            });
            setOpen(false);
            router.back();
          } catch (e) {
            notify('Could not cancel', toUserMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
