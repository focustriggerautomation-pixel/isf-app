import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import {
  LibreBaskerville_400Regular,
  LibreBaskerville_400Regular_Italic,
  LibreBaskerville_700Bold,
} from '@expo-google-fonts/libre-baskerville';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/features/auth';
import { LoadingState } from '@/components/ui';
import { SessionServices } from '@/lib/sessionServices';
import { ROLE_GROUP } from '@/navigation/roles';
import { loadAppearance, useTheme } from '@/theme';

type NavigationTheme = typeof DefaultTheme;

SplashScreen.preventAutoHideAsync().catch(() => {});
// The saved light/dark choice (Profile → Appearance) is read while the splash screen shows.
void loadAppearance();

/** Friendly fallback for unexpected render errors anywhere in the app. */
export { AppErrorBoundary as ErrorBoundary } from '@/components/ui';

/** Navigation containers use the app palette, so screen transitions never flash white. */
function useNavigationTheme(): NavigationTheme {
  const { colors, isDark } = useTheme();
  const base = isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.cta,
    },
  };
}

/** Root providers and the auth gate: each role only reaches its own route group. */
export default function RootLayout() {
  const navigationTheme = useNavigationTheme();
  const { isDark } = useTheme();
  return (
    <SafeAreaProvider>
      <ThemeProvider value={navigationTheme}>
        <AuthProvider>
          {/* Follows the app's palette, not the phone's, so it stays legible when they differ. */}
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <RootNavigator />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { status, session } = useAuth();
  const { colors } = useTheme();
  const role = session?.role;
  // Several roles can share a group (R-08: startups and speakers use the visitor screens).
  const inGroup = (group: string) => !!role && ROLE_GROUP[role] === group;
  // The website's typefaces (theme/typography). A font that fails to load falls back to the system font.
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    LibreBaskerville_400Regular,
    LibreBaskerville_400Regular_Italic,
    LibreBaskerville_700Bold,
  });
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    if (status !== 'loading' && fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [status, fontsReady]);

  if (!fontsReady) return null;

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <LoadingState label="Starting…" />
      </View>
    );
  }

  const navigator = (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Only ever rendered for a signed-in user (app/index.tsx); guarded so a session
          clearing while it's open unmounts it instead of calling useSession() signed out. */}
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(visitor)')}>
        <Stack.Screen name="(visitor)" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(volunteer)')}>
        <Stack.Screen name="(volunteer)" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(faculty)')}>
        <Stack.Screen name="(faculty)" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(desk)')}>
        <Stack.Screen name="(desk)" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(lead)')}>
        <Stack.Screen name="(lead)" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(admin)')}>
        <Stack.Screen name="(admin)" />
      </Stack.Protected>
      <Stack.Protected guard={inGroup('(jury)')}>
        <Stack.Screen name="(jury)" />
      </Stack.Protected>
    </Stack>
  );
  return session ? (
    <SessionServices uid={session.uid} inboxHref={`/${ROLE_GROUP[session.role]}/inbox`}>
      {navigator}
    </SessionServices>
  ) : (
    navigator
  );
}
