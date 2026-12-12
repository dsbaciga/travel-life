import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import ChronicleTripStream from '../ChronicleTripStream';
import ChroniclePhasePanel, { type ChroniclePhasePanelProps } from '../ChroniclePhasePanel';
import ChronicleInspector from '../ChronicleInspector';
import { testBlock } from './chronicleTestBlocks';
import { buildDayChronicle } from '../../../utils/dayChronicle';
import type { WeatherDisplay } from '../../../types/weather';
import type { FlightTracking, Transportation } from '../../../types/transportation';

const mocks = vi.hoisted(() => ({
  refreshFlightsForTrip: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../../../services/flightTracking.service', () => ({
  default: {
    refreshFlightsForTrip: (...args: unknown[]) => mocks.refreshFlightsForTrip(...args),
    getFlightStatus: vi.fn(),
  },
}));
vi.mock('../../LinkedEntitiesDisplay', () => ({
  default: (props: { entityType: string; entityId: number }) => (
    <div data-testid="linked-entities" data-entity-type={props.entityType} data-entity-id={props.entityId} />
  ),
}));
vi.mock('react-hot-toast', () => ({
  default: { error: (...args: unknown[]) => mocks.toastError(...args), success: vi.fn() },
}));

const tracking: FlightTracking = {
  id: 1,
  transportationId: 5,
  flightNumber: 'NH 105',
  airlineCode: 'NH',
  status: 'active',
  gate: 'B12',
  terminal: '3',
  baggageClaim: '7',
  departureDelay: 25,
  arrivalDelay: null,
  scheduledDeparture: null,
  actualDeparture: null,
  scheduledArrival: null,
  actualArrival: null,
  lastUpdatedAt: '2027-03-02T08:00:00.000Z',
  createdAt: '2027-03-01T00:00:00.000Z',
};

const rainy: WeatherDisplay = {
  date: '2027-03-02',
  high: 68,
  low: 50,
  conditions: 'Light rain',
  icon: 'weatherRain',
  precipitation: null,
  humidity: null,
  windSpeed: null,
  sunrise: null,
  sunset: null,
};

function leg(extra: Partial<Transportation> = {}): Transportation {
  return {
    id: 5,
    tripId: 10,
    type: 'flight',
    departureTime: '2027-03-02T09:00:00.000Z',
    arrivalTime: '2027-03-02T12:00:00.000Z',
    startTimezone: 'UTC',
    endTimezone: 'UTC',
    fromLocationName: 'Tokyo',
    toLocationName: 'Osaka',
    carrier: 'ANA',
    vehicleNumber: 'NH105',
    flightTracking: tracking,
    ...extra,
  } as unknown as Transportation;
}

function withClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  return { ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>), invalidate };
}

/** Makes the next refresh stay in flight until the returned function is called. */
function holdRefresh(): () => void {
  let release: () => void = () => undefined;
  mocks.refreshFlightsForTrip.mockImplementation(
    () => new Promise<unknown[]>((resolve) => (release = () => resolve([])))
  );
  return () => release();
}

beforeEach(() => {
  mocks.refreshFlightsForTrip.mockReset().mockResolvedValue([]);
  mocks.toastError.mockReset();
});

describe('Chronicle day weather chip in the whole-trip stream', () => {
  it('shows a chip on days with a forecast and none on days without', () => {
    render(
      <ChronicleTripStream
        days={['2027-03-01', '2027-03-02']}
        blocksByDay={new Map()}
        overlapsByDay={new Map()}
        todayKey={null}
        weatherByDay={{ '2027-03-02': rainy }}
        selectedDay="2027-03-01"
        selectedKey={null}
        displayCurrency="USD"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={vi.fn()}
      />
    );
    expect(within(screen.getByTestId('trip-day-2027-03-01')).queryByTestId('chronicle-weather-chip')).toBeNull();
    const chip = within(screen.getByTestId('trip-day-2027-03-02')).getByTestId('chronicle-weather-chip');
    expect(chip).toHaveAccessibleName(expect.stringContaining('Light rain'));
  });
});

describe('Flight status on a transport block', () => {
  it('carries the loaded flight tracking onto the block, and only for flights', () => {
    const base = {
      activities: [],
      lodging: [],
      journalEntries: [],
      foodLogs: [],
      expenses: [],
      locations: [],
      locationLinks: [],
      dayKey: '2027-03-02',
      resolveTimezone: (tz?: string | null) => tz || 'UTC',
    };
    const blocks = buildDayChronicle({
      ...base,
      transportation: [leg(), leg({ id: 6, type: 'train', flightTracking: undefined, vehicleNumber: null })],
    });
    expect(blocks.find((b) => b.key === 'transportation-5')?.flightTracking).toEqual(tracking);
    expect(blocks.find((b) => b.key === 'transportation-6')?.flightTracking ?? null).toBeNull();
  });

  it('shows the compact badge on a stream block that has flight tracking', () => {
    render(
      <ChronicleTripStream
        days={['2027-03-02']}
        blocksByDay={
          new Map([
            [
              '2027-03-02',
              [
                testBlock('transportation-5', { title: 'Tokyo → Osaka', flightTracking: tracking }),
                testBlock('transportation-6', { title: 'Osaka → Kyoto' }),
              ],
            ],
          ])
        }
        overlapsByDay={new Map()}
        todayKey={null}
        selectedDay="2027-03-02"
        selectedKey={null}
        displayCurrency="USD"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={vi.fn()}
      />
    );
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveAccessibleName('Flight status: active');
  });
});

describe('Inspector flight status', () => {
  const flightBlock = testBlock('transportation-5', {
    title: 'Tokyo → Osaka',
    entityType: 'transportation',
    flightTracking: tracking,
    raw: { name: '', notes: null, cost: null, currency: null, start: '2027-03-02T09:00:00.000Z' },
  });

  const renderInspector = (block = flightBlock) =>
    withClient(
      <ChronicleInspector
        tripId={10}
        block={block}
        dayKey="2027-03-02"
        defaultCurrency="USD"
      />
    );

  it('shows gate, terminal, delay and baggage', () => {
    renderInspector();
    const panel = screen.getByTestId('inspector-flight-status');
    expect(within(panel).getByText('NH 105')).toBeInTheDocument();
    expect(within(panel).getByText('B12')).toBeInTheDocument();
    expect(within(panel).getByText('3')).toBeInTheDocument();
    expect(within(panel).getByText('7')).toBeInTheDocument();
    expect(within(panel).getByText(/25 mins late/)).toBeInTheDocument();
  });

  it('refreshes the trip flights once, then reloads the transport list', async () => {
    const user = userEvent.setup();
    const release = holdRefresh();
    const { invalidate } = renderInspector();
    const button = screen.getByRole('button', { name: 'Refresh status' });
    await user.dblClick(button);
    release();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['transportation', 10] }));
    expect(mocks.refreshFlightsForTrip).toHaveBeenCalledTimes(1);
    expect(mocks.refreshFlightsForTrip).toHaveBeenCalledWith(10);
  });

  it('tells the user when the refresh fails', async () => {
    mocks.refreshFlightsForTrip.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    renderInspector();
    await user.click(screen.getByRole('button', { name: 'Refresh status' }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
  });

  it('has no flight panel on other items', () => {
    renderInspector(testBlock('activity-1', { title: 'Museum', raw: { name: 'Museum', notes: null, cost: null, currency: null, start: null } }));
    expect(screen.queryByTestId('inspector-flight-status')).toBeNull();
  });
});

describe('Go phase pocket reference', () => {
  function setup(overrides: Partial<ChroniclePhasePanelProps> = {}) {
    const props: ChroniclePhasePanelProps = {
      phase: 'go',
      tripId: 10,
      tripTimezone: 'Asia/Tokyo',
      activeDayIndex: 0,
      unscheduled: [],
      savedLinks: [],
      deadlines: [],
      totalPhotosCount: 0,
      journalCount: 0,
      inspectedKey: null,
      inlineInspectKey: null,
      renderInspector: () => null,
      onInspect: vi.fn(),
      onSchedule: vi.fn(),
      days: [],
      getDayLabel: (day) => day,
      onScheduleOnDay: vi.fn(),
      onAddNoDay: vi.fn(),
      noDayOpen: false,
      onNoDayOpenChange: vi.fn(),
      onUseSavedLink: vi.fn(),
      onImportBooking: vi.fn(),
      onOpenView: vi.fn(),
      onShare: vi.fn(),
      ...overrides,
    };
    return { props, ...withClient(<ChroniclePhasePanel {...props} />) };
  }

  it("shows today's weather in the user's units", () => {
    setup({ todayWeather: rainy });
    const today = screen.getByTestId('pocket-weather');
    expect(today).toHaveTextContent('Light rain, 68°F / 50°F');
  });

  it('hides weather and flight sections when there is nothing to show', () => {
    setup();
    expect(screen.queryByTestId('pocket-weather')).toBeNull();
    expect(screen.queryByTestId('pocket-flight')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refresh flights' })).toBeNull();
  });

  it("shows the weather for the day on screen when today has none", () => {
    setup({ dayWeather: rainy, dayLabel: 'Day 3' });
    const row = screen.getByTestId('pocket-weather');
    expect(row).toHaveTextContent('Day 3');
    expect(row).toHaveTextContent('Light rain, 68°F / 50°F');
    expect(row).not.toHaveTextContent('Today');
  });

  it("prefers today's weather over the day on screen", () => {
    setup({ todayWeather: rainy, dayWeather: { ...rainy, conditions: 'Clear' }, dayLabel: 'Day 3' });
    const row = screen.getByTestId('pocket-weather');
    expect(row).toHaveTextContent('Today');
    expect(row).toHaveTextContent('Light rain');
  });

  it('says so when neither today nor the day on screen has weather', () => {
    setup({ dayLabel: 'Day 3' });
    expect(screen.queryByTestId('pocket-weather')).toBeNull();
    expect(screen.getByTestId('pocket-weather-empty')).toHaveTextContent('None for Day 3');
  });

  it('shows no weather when today has no temperatures', () => {
    setup({ todayWeather: { ...rainy, high: null, low: null } });
    expect(screen.queryByTestId('pocket-weather')).toBeNull();
  });

  it('shows the next flight with its status in the trip time zone', () => {
    setup({ nextFlight: leg({ startTimezone: null as unknown as string }) });
    const flight = screen.getByTestId('pocket-flight');
    expect(within(flight).getByText('Tokyo to Osaka')).toBeInTheDocument();
    expect(within(flight).getByRole('status')).toHaveAccessibleName('Flight status: active');
    expect(flight).toHaveTextContent(/6:00\s?PM/);
  });

  it('refreshes flights once for a double click, then reloads transport', async () => {
    const user = userEvent.setup();
    const release = holdRefresh();
    const { invalidate } = setup({ nextFlight: leg() });
    await user.dblClick(screen.getByRole('button', { name: 'Refresh flights' }));
    release();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['transportation', 10] }));
    expect(mocks.refreshFlightsForTrip).toHaveBeenCalledTimes(1);
    expect(mocks.refreshFlightsForTrip).toHaveBeenCalledWith(10);
  });
});
