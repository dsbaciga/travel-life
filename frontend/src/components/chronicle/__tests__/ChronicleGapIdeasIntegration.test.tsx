import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleTripStream from '../ChronicleTripStream';
import type { TripPhase } from '../../../hooks/useTripPhase';
import { testBlock } from './chronicleTestBlocks';

const getTravelTimes = vi.fn();
vi.mock('../../../services/dayTravelTime.service', () => ({
  dayTravelTimeService: { getTravelTimes: (...args: unknown[]) => getTravelTimes(...args) },
}));

const DAY = '2099-03-01';
const PLACE = { latitude: 48.8566, longitude: 2.3522 };
const at = (h: number) => `${DAY}T${String(h).padStart(2, '0')}:00:00.000Z`;

function activity(key: string, time: string, endTime: string | null) {
  return testBlock(key, {
    title: key,
    time,
    allDay: false,
    point: PLACE,
    raw: { name: key, notes: null, cost: null, currency: null, start: null, endTime },
  } as Parameters<typeof testBlock>[1]);
}

function setup(opts: { canEdit: boolean; phase?: TripPhase; first?: ReturnType<typeof activity>; second?: ReturnType<typeof activity> }) {
  const blocks = [opts.first ?? activity('activity-1', at(10), at(12)), opts.second ?? activity('activity-2', at(14), null)];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ChronicleTripStream
        days={[DAY]}
        blocksByDay={new Map([[DAY, blocks]])}
        tripId={7}
        canEdit={opts.canEdit}
        phase={opts.phase ?? 'plan'}
        overlapsByDay={new Map()}
        todayKey={null}
        selectedDay={DAY}
        selectedKey={null}
        displayCurrency="EUR"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={vi.fn()}
      />
    </QueryClientProvider>
  );
}

describe('gap ideas in the whole-trip stream', () => {
  beforeEach(() => {
    getTravelTimes.mockReset();
    getTravelTimes.mockResolvedValue([]);
  });

  it('shows the free time and "Ideas nearby" for an editor on a 2-hour gap', () => {
    setup({ canEdit: true });
    expect(screen.getByText('2 h free')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ideas nearby/ })).toBeInTheDocument();
  });

  it('shows the free time but no ideas to a viewer', () => {
    setup({ canEdit: false });
    expect(screen.getByText('2 h free')).toBeInTheDocument();
    expect(screen.queryByText(/Ideas nearby/)).toBeNull();
  });

  it('offers no ideas while reliving the trip', () => {
    setup({ canEdit: true, phase: 'relive' });
    expect(screen.queryByText(/Ideas nearby/)).toBeNull();
  });

  it('offers no ideas when the earlier item has no end time', () => {
    setup({ canEdit: true, first: activity('activity-1', at(10), null) });
    expect(screen.queryByText(/Ideas nearby/)).toBeNull();
  });

  it('shows the free time and "Ideas nearby" for an hour-long gap', () => {
    setup({ canEdit: true, first: activity('activity-1', at(10), at(12)), second: activity('activity-2', at(13), null) });
    expect(screen.getByRole('button', { name: /Ideas nearby/ })).toBeInTheDocument();
    expect(screen.getByText('1 h free')).toBeInTheDocument();
  });
});
