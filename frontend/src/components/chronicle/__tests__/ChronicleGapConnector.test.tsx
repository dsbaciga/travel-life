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

describe('ChronicleGapConnector', () => {
  it('shows the error wording with an icon, not colour alone', () => {
    render(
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
    render(<ChronicleGapConnector gap={gap({ freeMinutes: 200 })} travel={null} />);
    expect(screen.getByTestId('chronicle-gap')).toHaveClass('print:hidden');
    expect(screen.getByText('3 h 20 min free')).toBeInTheDocument();
  });

  it('renders nothing when there is nothing to say', () => {
    const { container } = render(<ChronicleGapConnector gap={gap({ freeMinutes: 20 })} travel={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws renderGapExtras even when there is no travel text', () => {
    render(
      <ChronicleGapConnector
        gap={gap({ freeMinutes: 20 })}
        renderGapExtras={(g) => <div>extras for {g.afterKey}</div>}
      />
    );
    expect(screen.getByText('extras for a')).toBeInTheDocument();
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
  const wrap = (ui: React.ReactElement) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  };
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
    expect(screen.queryByTestId('chronicle-gap')).toBeNull();
  });

  it('keeps the free time when travel is unavailable', async () => {
    getTravelTimes.mockRejectedValue(new Error('offline'));
    wrap(<Harness blocks={[block('a', at(10), A, at(11)), block('b', at(15), B)]} />);
    expect(await screen.findByText('4 h free')).toBeInTheDocument();
  });

  it('makes no request without coordinates', () => {
    wrap(<Harness blocks={[block('a', at(13), null, at(15)), block('b', at(15, 10), null)]} />);
    expect(getTravelTimes).not.toHaveBeenCalled();
    expect(screen.queryByTestId('chronicle-gap')).toBeNull();
  });
});
