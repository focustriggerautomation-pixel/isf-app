import type { ReactNode } from 'react';
import { Banner } from './Banner';
import { Screen } from './Screen';

/** A pushed form: back button, title, and the save error (if any) above the fields. */
export function FormScreen({ title, error, children }: { title: string; error?: string | null; children: ReactNode }) {
  return (
    <Screen title={title} showBack>
      {error ? <Banner tone="danger" title="Not saved" message={error} /> : null}
      {children}
    </Screen>
  );
}
