/**
 * Command palette (GlobalSearch) tests
 *
 * - GS-001: results are grouped under type headings and a result opens its url
 * - GS-002: arrow keys walk the grouped order and Enter opens the highlighted result
 * - GS-003: on a Chronicle trip page the palette offers "Add to today" and posts a compose command
 * - GS-004: typing a day number offers "Add to day N" / "Go to day N"
 * - GS-005: no trip actions off a trip page, on a `?tab=` view, or in the tabs layout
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
import { useNavigationStore } from '../../store/navigationStore';
import { useTripCommandStore } from '../../store/tripCommandStore';

const RESULTS: SearchResult[] = [
  { id: 1, type: 'photo', title: 'Sunset', subtitle: 'Mar 3, 2026', tripId: 5, tripTitle: 'Japan', url: '/trips/5?tab=photos&photo=1' },
  { id: 2, type: 'lodging', title: 'Park Hotel', subtitle: 'Mar 2, 2026 · Tokyo', tripId: 5, tripTitle: 'Japan', url: '/trips/5?tab=lodging&edit=2' },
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
    useNavigationStore.setState({ layout: 'chronicle' });
    useTripCommandStore.setState({ pending: null });
  });

  it('GS-001: groups results by type and opens a result url', async () => {
    renderPalette();
    await search('japan');

    const groups = await screen.findAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Trips', 'Stays', 'Photos']);
    expect(screen.getByText('Mar 2, 2026 · Tokyo · Japan')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Park Hotel'));
    // Rebuilt from the result's type and id for the Chronicle layout (the server URL is the tabs one).
    expect(screen.getByTestId('location')).toHaveTextContent('/trips/5?item=lodging-2');
  });

  it('GS-001b: the tabs layout keeps the tab link', async () => {
    useNavigationStore.setState({ layout: 'tabs' });
    renderPalette();
    await search('japan');
    fireEvent.click(await screen.findByText('Park Hotel'));
    expect(screen.getByTestId('location')).toHaveTextContent('/trips/5?tab=lodging&edit=2');
  });

  it('GS-006: offers the two layouts you are not using', async () => {
    renderPalette('/dashboard');
    await search('layout');
    expect(await screen.findByText('Switch trip layout to Tabs')).toBeInTheDocument();
    expect(screen.getByText('Switch trip layout to Sidebar')).toBeInTheDocument();
    expect(screen.queryByText('Switch trip layout to Chronicle')).not.toBeInTheDocument();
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
    expect(screen.getByTestId('location')).toHaveTextContent('/trips/5?tab=photos&photo=1');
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

  it('GS-005: no trip actions off a trip page, on a tab view, or in the tabs layout', async () => {
    const { unmount } = renderPalette('/trips');
    expect(screen.queryByText('Add to today')).not.toBeInTheDocument();
    unmount();

    const tab = renderPalette('/trips/5?tab=journal');
    expect(screen.queryByText('Add to today')).not.toBeInTheDocument();
    tab.unmount();

    useNavigationStore.setState({ layout: 'tabs' });
    renderPalette('/trips/5');
    expect(screen.queryByText('Add to today')).not.toBeInTheDocument();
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
