/**
 * Command palette (GlobalSearch) tests
 *
 * - GS-001: results are grouped under type headings and a result opens its url
 * - GS-002: arrow keys walk the grouped order and Enter opens the highlighted result
 * - GS-003: on a Chronicle trip page the palette offers "Add to today" and posts a compose command
 * - GS-004: typing a day number offers "Add to day N" / "Go to day N"
 * - GS-005: no trip actions off a trip page
 * - GS-006: "today" and "tomorrow" in a typed capture mean the open trip's day, not the UTC date
 * - GS-008: a user who hides costs gets no expenses, and a typed amount is not offered as one
 * - GS-007: falls back to IndexedDB offline search when network/offline error occurs
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import type { SearchResult } from '../../services/search.service';

const { globalSearch, searchGrouped, getLastRebuild } = vi.hoisted(() => ({
  globalSearch: vi.fn(),
  searchGrouped: vi.fn(),
  getLastRebuild: vi.fn(),
}));
vi.mock('../../services/search.service', () => ({ default: { globalSearch } }));
vi.mock('../../services/offlineSearch.service', () => ({
  offlineSearchService: {
    searchGrouped,
    getLastRebuild,
    needsRebuild: vi.fn().mockResolvedValue(false),
    rebuildAllIndexes: vi.fn().mockResolvedValue(0),
  },
  default: {
    searchGrouped,
    getLastRebuild,
    needsRebuild: vi.fn().mockResolvedValue(false),
    rebuildAllIndexes: vi.fn().mockResolvedValue(0),
  },
}));

import GlobalSearch from '../GlobalSearch';
import { useTripCommandStore } from '../../store/tripCommandStore';
import { useAuthStore } from '../../store/authStore';
import { getQueryClient } from '../../lib/queryClientSetup';

const RESULTS: SearchResult[] = [
  { id: 1, type: 'photo', title: 'Sunset', subtitle: 'Mar 3, 2026', tripId: 5, tripTitle: 'Japan', url: '/trips/5?view=photos&photo=1' },
  { id: 2, type: 'lodging', title: 'Park Hotel', subtitle: 'Mar 2, 2026 · Tokyo', tripId: 5, tripTitle: 'Japan', url: '/trips/5?item=lodging-2' },
  { id: 3, type: 'trip', title: 'Japan', subtitle: 'Planning', url: '/trips/5' },
];

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderPalette(path = '/trips/5') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <GlobalSearch embedded />
      <LocationProbe />
    </MemoryRouter>
  );
}

async function search(text: string) {
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: text } });
  return input;
}

describe('GlobalSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalSearch.mockResolvedValue({ results: RESULTS, total: RESULTS.length });
    searchGrouped.mockResolvedValue({ groups: [], total: 0, query: '', timestamp: Date.now() });
    getLastRebuild.mockResolvedValue(null);
    useTripCommandStore.setState({ pending: null });
  });

  it('GS-001: groups results by type and opens a result url', async () => {
    renderPalette();
    await search('japan');

    const groups = await screen.findAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Trips', 'Stays', 'Photos']);
    expect(screen.getByText('Mar 2, 2026 · Tokyo · Japan')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Park Hotel'));
    expect(screen.getByTestId('location')).toHaveTextContent('/trips/5?item=lodging-2');
  });

  it('GS-002: keyboard follows the grouped order, not the API order', async () => {
    renderPalette();
    const input = await search('japan');
    await screen.findByText('Park Hotel');
    // The list restarts at the top once results land; wait for that before moving.
    await waitFor(() =>
      expect(screen.getByText('Japan', { selector: 'div.font-medium' }).closest('button')).toHaveClass('border-l-4')
    );

    // Grouped order: trip, stay, photo. The API sent photo first.
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('location')).toHaveTextContent('/trips/5?view=photos&photo=1');
  });

  it('GS-003: "Add to today" posts a compose command for the open trip', async () => {
    renderPalette();
    fireEvent.click(await screen.findByText('Add to today'));
    const pending = useTripCommandStore.getState().pending;
    expect(pending).toMatchObject({ kind: 'compose', tripId: 5, day: 'today' });
  });

  it('GS-004: a day number offers add and go-to actions for that day', async () => {
    globalSearch.mockResolvedValue({ results: [], total: 0 });
    renderPalette();
    const input = await search('day 3');
    expect(await screen.findByText('Add to day 3')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing matches/)).not.toBeInTheDocument();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(useTripCommandStore.getState().pending).toMatchObject({ kind: 'goto-day', tripId: 5, day: 3 })
    );
  });

  it('GS-005: no trip actions off a trip page', async () => {
    renderPalette('/trips');
    expect(screen.queryByText('Add to today')).not.toBeInTheDocument();
  });

  it("GS-006: a typed capture's \"tomorrow\" follows the open trip's zone, not UTC", async () => {
    // 20:00 UTC on 1 March is 09:00 on 2 March in Auckland, so tomorrow there is the 3rd (UTC says the 2nd).
    vi.useFakeTimers({ now: new Date('2027-03-01T20:00:00Z'), toFake: ['Date'] });
    try {
      getQueryClient().setQueryData(['trip', 5], { id: 5, timezone: 'Pacific/Auckland' });
      renderPalette();
      await search('lunch tomorrow 12:30');
      fireEvent.click(await screen.findByText(/lunch.*2027-03-03/i));
      const pending = useTripCommandStore.getState().pending;
      expect(pending).toMatchObject({ kind: 'compose', tripId: 5, prefill: { dayKey: '2027-03-03' } });
    } finally {
      getQueryClient().removeQueries({ queryKey: ['trip', 5] });
      vi.useRealTimers();
    }
  });

  it('GS-008: hides expenses and amounts from a user who hides costs', async () => {
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      globalSearch.mockResolvedValue({
        results: [...RESULTS, { id: 9, type: 'expense', title: 'Taxi fare', tripId: 5, tripTitle: 'Japan', url: '/trips/5?item=expense-9' }],
        total: 4,
      });
      renderPalette();
      await search('souvenirs $12.30');
      expect(await screen.findByText('Park Hotel')).toBeInTheDocument();
      expect(screen.queryByText('Taxi fare')).not.toBeInTheDocument();

      fireEvent.click(screen.getByText('Log Activity: "souvenirs"'));
      const pending = useTripCommandStore.getState().pending;
      expect(pending).toMatchObject({ kind: 'compose', prefill: { type: 'activity', notes: 'souvenirs $12.30' } });
      expect(pending).not.toHaveProperty('prefill.cost');
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('GS-007: falls back to IndexedDB offline search when online search fails with a network error', async () => {
    globalSearch.mockRejectedValue(new TypeError('Failed to fetch'));
    searchGrouped.mockResolvedValue({
      groups: [
        {
          entityType: 'LOCATION',
          label: 'Locations',
          results: [
            {
              entityType: 'LOCATION',
              entityId: '12',
              tripId: '5',
              title: 'Fushimi Inari',
              subtitle: 'Kyoto Shrine',
              matchedField: 'title',
              snippet: 'Kyoto Shrine',
              score: 95,
              url: '/trips/5?item=location-12',
            },
          ],
        },
      ],
      total: 1,
      query: 'fushimi',
      timestamp: Date.now(),
    });

    renderPalette();
    await search('fushimi');

    expect(await screen.findByText(/Fushimi/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Fushimi/).closest('button')!);
    expect(screen.getByTestId('location')).toHaveTextContent('/trips/5?item=location-12');
  });
});
