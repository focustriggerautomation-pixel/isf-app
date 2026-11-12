import { Switch, type SwitchProps } from 'react-native';
import { useTheme } from '@/theme';

/** The platform switch in the app palette (the platform defaults are teal or blue). */
export function Toggle(props: SwitchProps) {
  const { colors } = useTheme();
  return (
    <Switch
      trackColor={{ false: colors.controlTrack, true: colors.primary }}
      thumbColor={colors.surface}
      ios_backgroundColor={colors.controlTrack}
      {...props}
    />
  );
}
