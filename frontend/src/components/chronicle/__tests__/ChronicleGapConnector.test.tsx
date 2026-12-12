import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleGapConnector from '../ChronicleGapConnector';
import { useGapRenderer } from '../useGapRenderer';
import { ChronicleBlockList } from '../ChronicleBlockRow';
import type { DayGap } from '../../../utils/dayGaps';
import type { ChronicleBlock } from '../../../utils/dayChronicle';

const getTravelTimes = vi.fn();
vi.mock('../../../services/dayTravelTime.service', () => ({
  dayTravelTimeService: { getTravelTimes: (...args: unknown[]) => getTravelTimes(...args) },
}));

const A = { latitude: 48.8566, longitude: 2.3522 };
const B = { latitude: 48.8738, longitude: 2.295 };
const at = (h: number, m = 0) => `2026-10-14T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`;

function block(key: string, time: string, point: typeof A | null, endTime?: string): ChronicleBlock {
  return {
    key,
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: key,
    subtitle: null,
    notes: null,
    time,
    timezone: 'UTC',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point,
    endPoint: null,
    raw: { name: key, notes: null, cost: null, currency: null, start: null, endTime: endTime ?? null },
  };
}

const gap = (extra: Partial<DayGap> = {}): DayGap => ({
  afterKey: 'a',
  beforeKey: 'b',
  startIso: at(15),
  endIso: at(15, 10),
  freeMinutes: 10,
  near: A,
  endKnown: true,
  from: A,
  to: B,
  ...extra,
});

const wrap = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

describe('ChronicleGapConnector', () => {
  it('shows the error wording with an icon, not colour alone', () => {
    wrap(
      <ChronicleGapConnector
        gap={gap()}
        travel={{ mode: 'drive', distanceKm: 8, durationMinutes: 35, source: 'route' }}
      />
    );
    expect(screen.getByText('Not enough time: 35 min drive, 10 min free')).toBeInTheDocument();
    expect(screen.getByTestId('chronicle-gap')).toHaveAttribute('data-tone', 'impossible');
    expect(screen.getByTestId('chronicle-gap').querySelector('svg')).not.toBeNull();
  });

  it('is hidden in print', () => {
    wrap(<ChronicleGapConnector gap={gap({ freeMinutes: 200 })} travel={null} />);
    expect(screen.getByTestId('chronicle-gap')).toHaveClass('print:hidden');
    expect(screen.getByText('3 h 20 min free')).toBeInTheDocument();
  });

  it('renders nothing when there is nothing to say', () => {
    const { container } = wrap(<ChronicleGapConnector gap={gap({ freeMinutes: 20, from: null, to: null })} travel={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws renderGapExtras even when there is no travel text', () => {
    wrap(
      <ChronicleGapConnector
        gap={gap({ freeMinutes: 20, from: null, to: null })}
        renderGapExtras={(g) => <div>extras for {g.afterKey}</div>}
      />
    );
    expect(screen.getByText('extras for a')).toBeInTheDocument();
  });

  describe('directions', () => {
    it('offers one-tap directions from where the earlier item ends to the later item, named', () => {
      wrap(
        <ChronicleGapConnector
          gap={gap({ freeMinutes: 60 })}
          travel={{ mode: 'walk', distanceKm: 1, durationMinutes: 14, source: 'route' }}
          fromName="Louvre"
          toName="Eiffel Tower"
        />
      );
      expect(screen.getByRole('button', { name: 'Directions from Louvre to Eiffel Tower' })).toBeInTheDocument();
      // One line per gap: the travel text and the button share the connector.
      expect(screen.getAllByTestId('chronicle-gap')).toHaveLength(1);
      expect(screen.getByTestId('chronicle-gap')).toHaveClass('print:hidden');
    });

    it('still offers directions when there is no travel text to show', () => {
      wrap(<ChronicleGapConnector gap={gap({ freeMinutes: 20 })} travel={null} fromName="A" toName="B" />);
      expect(screen.getByRole('button', { name: 'Directions from A to B' })).toBeInTheDocument();
    });

    it('has no directions for the same place or missing coordinates', () => {
      const { unmount } = wrap(<ChronicleGapConnector gap={gap({ freeMinutes: 200, to: A })} travel={null} />);
      expect(screen.queryByRole('button', { name: /Directions/ })).toBeNull();
      expect(screen.getByText('3 h 20 min free')).toBeInTheDocument();
      unmount();
      wrap(<ChronicleGapConnector gap={gap({ freeMinutes: 200, to: null })} travel={null} />);
      expect(screen.queryByRole('button', { name: /Directions/ })).toBeNull();
    });
  });
});

describe('useGapRenderer in a block list', () => {
  // Braces: a function returned from beforeEach would be run as a teardown.
  beforeEach(() => {
    getTravelTimes.mockReset();
  });

  function Harness({ blocks, tripId = 7 }: { blocks: ChronicleBlock[]; tripId?: number }) {
    const renderGap = useGapRenderer(tripId, blocks);
    return (
      <ChronicleBlockList
        blocks={blocks}
        renderGap={renderGap}
        renderRow={(b) => <div>{b.title}</div>}
      />
    );
  }
  const blocks = [block('a', at(13), A, at(15)), block('b', at(15, 10), B)];

  it('shows the travel time between consecutive items once it arrives', async () => {
    getTravelTimes.mockResolvedValue([{ mode: 'drive', distanceKm: 8, durationMinutes: 35, source: 'route' }]);
    wrap(<Harness blocks={blocks} />);
    expect(await screen.findByText('Not enough time: 35 min drive, 10 min free')).toBeInTheDocument();
    expect(getTravelTimes).toHaveBeenCalledTimes(1);
    expect(getTravelTimes.mock.calls[0][0]).toBe(7);
  });

  it('falls back quietly to nothing when the request fails', async () => {
    getTravelTimes.mockRejectedValue(new Error('offline'));
    wrap(<Harness blocks={blocks} />);
    await waitFor(() => expect(getTravelTimes).toHaveBeenCalled());
    // No travel text, but the one-tap directions line stays (the stops have coordinates).
    expect(screen.queryByText(/Not enough time|walk|drive/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Directions from a to b' })).toBeInTheDocument();
  });

  it('keeps the free time when travel is unavailable', async () => {
    getTravelTimes.mockRejectedValue(new Error('offline'));
    wrap(<Harness blocks={[block('a', at(10), A, at(11)), block('b', at(15), B)]} />);
    expect(await screen.findByText('4 h free')).toBeInTheDocument();
  });

  it('draws the connector directly above the item it leads to, not under a check-in in between (GAP-010)', async () => {
    getTravelTimes.mockResolvedValue([{ mode: 'drive', distanceKm: 20, durationMinutes: 24, source: 'route' }]);
    const checkIn = { ...block('c', at(15), null), entityType: 'lodging' as const, title: 'Check in' };
    const tour = block('a', at(9), A, at(10, 30));
    const dinner = block('b', at(20), B);
    wrap(<Harness blocks={[tour, checkIn, dinner]} />);

    const gapEl = await screen.findByTestId('chronicle-gap');
    const items = Array.from(document.querySelectorAll('ul > li'));
    expect(items).toHaveLength(3);
    // Order in the list: tour, check in, then the connector directly above dinner.
    expect(items[0].textContent).toBe('a');
    expect(items[1].textContent).toBe('Check in');
    expect(items[1].querySelector('[data-testid="chronicle-gap"]')).toBeNull();
    expect(items[2].firstElementChild).toBe(gapEl);
    expect(items[2].lastElementChild?.textContent).toBe('b');
    // Valid markup: the connector sits inside its list item, which is a direct child of the list.
    expect(gapEl.closest('li')?.parentElement?.tagName).toBe('UL');
  });

  it('makes no request without coordinates', () => {
    wrap(<Harness blocks={[block('a', at(13), null, at(15)), block('b', at(15, 10), null)]} />);
    expect(getTravelTimes).not.toHaveBeenCalled();
    expect(screen.queryByTestId('chronicle-gap')).toBeNull();
  });
});

describe('gap line and Now-Line together', () => {
  beforeEach(() => {
    getTravelTimes.mockReset();
    getTravelTimes.mockResolvedValue([{ mode: 'drive', distanceKm: 20, durationMinutes: 24, source: 'route' }]);
  });

  function Stream({ now }: { now: number | null }) {
    const blocks = [block('a', at(9), A, at(10)), block('b', at(15), B)];
    const renderGap = useGapRenderer(7, blocks);
    return (
      <ChronicleBlockList
        blocks={blocks}
        renderGap={renderGap}
        nowLineIndex={now}
        renderNowLine={() => <div data-testid="now">now</div>}
        renderRow={(b) => <div>{b.title}</div>}
      />
    );
  }
  const wrapStream = (ui: React.ReactElement) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  };

  it('shows both between two items, valid markup, and the gap still touches the item it leads to', async () => {
    wrapStream(<Stream now={1} />);
    const gapEl = await screen.findByTestId('chronicle-gap');
    const nowEl = screen.getByTestId('now');
    const list = document.querySelector('ul');
    const entries = Array.from(list?.children ?? []);
    // a, the Now-Line, then b with its gap line at the top of the same list entry.
    expect(entries.map((li) => li.tagName)).toEqual(['LI', 'LI', 'LI']);
    expect(entries[0].textContent).toBe('a');
    expect(entries[1]).toContainElement(nowEl);
    expect(entries[2].firstElementChild).toBe(gapEl);
    expect(entries[2].lastElementChild?.textContent).toBe('b');
    // Nothing is nested inside anything else it should not be in.
    expect(gapEl.closest('li')?.parentElement).toBe(list);
    expect(nowEl.closest('li')?.parentElement).toBe(list);
    expect(gapEl.querySelector('[data-testid="now"]')).toBeNull();
  });

  it('shows the Now-Line after the last item without a gap line', async () => {
    wrapStream(<Stream now={2} />);
    await screen.findByTestId('chronicle-gap');
    const entries = Array.from(document.querySelector('ul')?.children ?? []);
    expect(entries).toHaveLength(3);
    expect(entries[2]).toContainElement(screen.getByTestId('now'));
  });
});
