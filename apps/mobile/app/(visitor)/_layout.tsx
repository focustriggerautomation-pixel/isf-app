import { Stack } from 'expo-router';

/** Role group: bottom tabs plus detail screens pushed on top of them. */
export default function GroupLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
