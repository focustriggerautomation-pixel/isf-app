import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { Resource } from '@/lib/resource';
import { ResourceView } from './StateView';

const base = { error: null, isStale: false, lastUpdated: null, refresh: jest.fn() };

describe('ResourceView', () => {
  it('shows loading', async () => {
    await render(
      <ResourceView resource={{ ...base, status: 'loading', data: undefined }}>{() => <Text>data</Text>}</ResourceView>,
    );
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('shows an error with retry', async () => {
    const refresh = jest.fn();
    await render(
      <ResourceView
        resource={{ ...base, refresh, status: 'error', data: undefined, error: 'You appear to be offline.' }}
      >
        {() => <Text>data</Text>}
      </ResourceView>,
    );
    expect(screen.getByText('You appear to be offline.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(refresh).toHaveBeenCalled();
  });

  it('shows the empty state', async () => {
    const resource: Resource<string[]> = { ...base, status: 'ready', data: [] };
    await render(
      <ResourceView resource={resource} isEmpty={(d) => d.length === 0} empty={{ title: 'No tasks yet' }}>
        {() => <Text>data</Text>}
      </ResourceView>,
    );
    expect(screen.getByText('No tasks yet')).toBeTruthy();
  });

  it('shows stale cached data with a banner', async () => {
    const resource: Resource<string[]> = {
      ...base,
      status: 'ready',
      data: ['a'],
      isStale: true,
      lastUpdated: Date.parse('2026-12-18T03:30:00Z'),
    };
    await render(<ResourceView resource={resource}>{(d) => <Text>{d.join(',')}</Text>}</ResourceView>);
    expect(screen.getByText('Showing saved information')).toBeTruthy();
    expect(screen.getByText('a')).toBeTruthy();
  });
});
