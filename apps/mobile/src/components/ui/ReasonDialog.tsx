import { useState } from 'react';
import { KeyboardAvoidingView, Modal, View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { TextField } from './TextField';

interface ReasonDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
  /** When false, the reason is optional. */
  required?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

/** Confirmation with a reason, for high-impact actions that must be audited (§3.6). */
export function ReasonDialog(props: ReasonDialogProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      onRequestClose={props.onCancel}
      accessibilityViewIsModal
    >
      {/* Mounted only while open, so every opening starts with an empty reason. */}
      {props.visible ? <DialogBody {...props} /> : null}
    </Modal>
  );
}

function DialogBody({
  title,
  message,
  confirmLabel,
  destructive,
  required = true,
  busy,
  error,
  onConfirm,
  onCancel,
}: ReasonDialogProps) {
  const { colors, spacing, radii, shadows } = useTheme();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = required && reason.trim().length < 3;
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.overlay, padding: spacing.lg }}
    >
      <View
        style={{
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
          backgroundColor: colors.surface,
          borderRadius: radii.xl,
          borderCurve: 'continuous',
          padding: spacing.xl,
          gap: spacing.md,
          boxShadow: shadows.raised,
        }}
      >
        <AppText variant="heading">{title}</AppText>
        {message ? <AppText tone="muted">{message}</AppText> : null}
        <TextField
          label={required ? 'Reason (recorded in the audit log)' : 'Note (optional)'}
          value={reason}
          onChangeText={setReason}
          multiline
          error={touched && invalid ? 'Please give a reason (at least 3 characters)' : error}
          autoFocus
        />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label="Cancel" variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
          <Button
            label={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            loading={busy}
            style={{ flex: 1 }}
            onPress={() => {
              setTouched(true);
              if (!invalid) onConfirm(reason.trim());
            }}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
