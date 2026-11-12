import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { REGISTRATION_CATEGORY_LABELS, type DeskRegistrationView } from '@isf/shared';
import {
  Banner,
  Button,
  CheckInBadge,
  EmptyState,
  ListRow,
  RegistrationStatusBadge,
  Screen,
  TextField,
} from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/offline';
import { checkinRepository } from '../repository';

/** Desk search by name prefix or reference code (minimised results). */
export function SearchScreen() {
  const router = useRouter();
  const online = useIsOnline();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<DeskRegistrationView[] | null>(null);

  const search = async () => {
    setBusy(true);
    setError(null);
    try {
      setResults((await checkinRepository.search({ query: q })).results);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Find visitor">
      {!online ? <Banner tone="warning" title="Offline" message="Search needs a connection." /> : null}
      <TextField
        label="Name or reference code"
        value={q}
        onChangeText={setQ}
        autoCapitalize="none"
        returnKeyType="search"
        onSubmitEditing={search}
        placeholder="e.g. Asha or ISF26-AB12CD34"
        testID="desk-search-input"
      />
      <Button
        label="Search"
        icon="search-outline"
        onPress={search}
        loading={busy}
        disabled={q.trim().length < 2 || !online}
        testID="desk-search-submit"
      />
      {error ? <Banner tone="danger" title="Search failed" message={error} /> : null}
      {results && results.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="No matches"
          message="Check the spelling or ask for the reference code."
        />
      ) : null}
      {results?.map((r) => (
        <ListRow
          key={r.registrationId}
          title={r.fullName}
          subtitle={`${REGISTRATION_CATEGORY_LABELS[r.category]} · ${r.referenceCode}`}
          meta={r.organisation}
          right={
            r.status === 'approved' ? (
              <CheckInBadge status={r.checkInStatus} />
            ) : (
              <RegistrationStatusBadge status={r.status} />
            )
          }
          onPress={() => router.push(`/(desk)/checkin?registrationId=${r.registrationId}` as Href)}
          testID={`desk-result-${r.referenceCode}`}
        />
      ))}
    </Screen>
  );
}
