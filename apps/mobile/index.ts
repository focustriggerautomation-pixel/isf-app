/**
 * App entry. In development and preview builds a fatal JavaScript error is
 * shown on screen (message and the first lines of the stack) instead of the
 * app closing silently, so testers can report what went wrong. Production
 * builds keep React Native's default handling.
 */
import { Alert } from 'react-native';

// ErrorUtils is React Native's global error hook; the web build has none.
if (process.env.EXPO_PUBLIC_APP_ENV !== 'production' && typeof ErrorUtils !== 'undefined') {
  const defaultHandler = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    if (!isFatal) {
      defaultHandler(error, isFatal);
      return;
    }
    const e = error instanceof Error ? error : new Error(String(error));
    const stack = (e.stack ?? '').split('\n').slice(1, 6).join('\n');
    Alert.alert('The app hit an error', `${e.message}\n\n${stack}\n\nPlease send a screenshot of this to the team.`);
  });
}

// Loaded after the handler is in place, so errors while the app starts are caught too.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('expo-router/entry');
