import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/** True unless the device reports no internet connection. */
export function useIsOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        setOnline(state.isConnected !== false && state.isInternetReachable !== false);
      }),
    [],
  );
  return online;
}

/** Subscribe to transitions back online (used to flush the write queue). */
export function onReconnect(listener: () => void): () => void {
  let wasOnline = true;
  return NetInfo.addEventListener((state) => {
    const online = state.isConnected !== false && state.isInternetReachable !== false;
    if (online && !wasOnline) listener();
    wasOnline = online;
  });
}
