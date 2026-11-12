import { useContext } from 'react';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Safe-area insets, or none without a provider (unit tests, some embeds), instead of throwing. */
export const useInsets = (): EdgeInsets => useContext(SafeAreaInsetsContext) ?? NONE;
