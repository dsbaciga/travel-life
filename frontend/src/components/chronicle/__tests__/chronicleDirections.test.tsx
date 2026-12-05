import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { chronicleDirectionsDestination, chronicleDirectionsOrigin } from '../chronicleDirections';
import ChronicleInspector from '../ChronicleInspector';
import { testBlock } from './chronicleTestBlocks';

vi.mock('../../../services/user.service', () => ({
  default: {
    getMapsSettings: vi.fn().mockResolvedValue({ preferredMapsApp: null }),
  },
}));
vi.mock('../../LinkPanel', () => ({ default: () => null }));
vi.mock('../../LinkedEntitiesDisplay', () => ({ default: () => null }));

const point = { latitude: 35.01, longitude: 135.77 };

describe('chronicleDirectionsDestination', () => {
  it('uses a place name or coordinates for an activity, and nothing for a bare title', () => {
    expect(chronicleDirectionsDestination(testBlock('activity-1'))).toBeNull();
    expect(chronicleDirectionsDestination(testBlock('activity-1', { point }))).toMatchObject({
      latitude: 35.01,
      longitude: 135.77,
    });
    expect(
      chronicleDirectionsDestination(testBlock('food-2', { place: { id: 3, name: 'Nishiki Market', city: 'Kyoto' } }))
    ).toMatchObject({ name: 'Nishiki Market' });
  });

  it('can navigate to a stay by name alone, using its address when it has one', () => {
    expect(chronicleDirectionsDestination(testBlock('lodging-1', { title: 'Hotel Kyoto' }))).toMatchObject({
      name: 'Hotel Kyoto',
    });
    const withAddress = testBlock('lodging-1', {
      title: 'Hotel Kyoto',
      raw: { name: 'Hotel Kyoto', address: '1 Karasuma', notes: null, cost: null, currency: null, start: null },
    });
    expect(chronicleDirectionsDestination(withAddress)).toMatchObject({ address: '1 Karasuma' });
  });

  it('uses the departure place of a transport, not its arrival', () => {
    const block = testBlock('transportation-1', {
      fromName: 'Kyoto Station',
      toName: 'Nara',
      point,
      endPoint: { latitude: 34.68, longitude: 135.8 },
    });
    expect(chronicleDirectionsDestination(block)).toMatchObject({ name: 'Kyoto Station', latitude: 35.01 });
  });

  it('has nothing for journal entries, expenses, or a transport with no departure', () => {
    expect(chronicleDirectionsDestination(testBlock('journal-1', { point }))).toBeNull();
    expect(chronicleDirectionsDestination(testBlock('expense-1', { point }))).toBeNull();
    expect(chronicleDirectionsDestination(testBlock('transportation-2'))).toBeNull();
  });
});

describe('chronicleDirectionsOrigin', () => {
  it('starts from where the nearest earlier item with a place leaves you', () => {
    const train = testBlock('transportation-1', { fromName: 'Kyoto', toName: 'Nara' });
    const note = testBlock('journal-1');
    const lunch = testBlock('food-1', { point });
    expect(chronicleDirectionsOrigin([train, note, lunch], lunch)).toMatchObject({ name: 'Nara' });
    expect(chronicleDirectionsOrigin([lunch], lunch)).toBeNull();
  });
});

describe('Details panel: Directions', () => {
  function renderPanel(block: ReturnType<typeof testBlock>) {
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ChronicleInspector tripId={1} block={block} dayKey="2026-10-17" defaultCurrency="USD" />
      </QueryClientProvider>
    );
  }

  it('shows Directions for an item with a place', () => {
    renderPanel(testBlock('activity-1', { title: 'Fushimi Inst', point }));
    expect(screen.getByRole('button', { name: /directions/i })).toBeInTheDocument();
  });

  it('shows nothing when there is nothing to navigate to', () => {
    renderPanel(testBlock('activity-1', { title: 'Free time' }));
    expect(screen.queryByRole('button', { name: /directions/i })).toBeNull();
  });
});
