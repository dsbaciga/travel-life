/**
 * Chronicle weather refresh
 *
 * Test cases:
 * - CWR-001: The button asks for fresh weather for the trip and puts it in the trip's weather query
 * - CWR-002: It is disabled while the refresh is in flight
 * - CWR-003: A failed refresh says so and leaves the weather as it was
 * - CWR-004: The Go phase's Pocket reference has the action next to today's weather
 * - CWR-005: The action is there in Go even when today has no forecast, and absent without a trip
 * - CWR-006: The Day view puts the refresh beside the forecast
 * - CWR-007: No refresh on a day with no forecast
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import WeatherRefreshButton from '../WeatherRefreshButton';
import DayWeather from '../DayWeather';
import ChroniclePhasePanel, { type ChroniclePhasePanelProps } from '../ChroniclePhasePanel';
import { tripWeatherQueryKey } from '../../../hooks/useTripWeather';
import type { WeatherDisplay } from '../../../types/weather';

const mocks = vi.hoisted(() => ({
  refreshAllWeather: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../../../services/weather.service', () => ({
  default: { refreshAllWeather: (...args: unknown[]) => mocks.refreshAllWeather(...args) },
}));
vi.mock('react-hot-toast', () => ({
  default: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
  },
}));

const sunny: WeatherDisplay = {
  date: '2027-03-02',
  high: 68,
  low: 50,
  conditions: 'Sunny',
  icon: 'weatherClear',
  precipitation: null,
  humidity: null,
  windSpeed: null,
  sunrise: null,
  sunset: null,
};

function withClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}

beforeEach(() => {
  mocks.refreshAllWeather.mockReset();
  mocks.toastSuccess.mockReset();
  mocks.toastError.mockReset();
});

describe('WeatherRefreshButton', () => {
  it('CWR-001: refreshes the trip weather and updates the cached forecast', async () => {
    const user = userEvent.setup();
    const fresh = [{ id: 1, date: '2027-03-02', conditions: 'Sunny' }];
    mocks.refreshAllWeather.mockResolvedValue(fresh);
    const { client } = withClient(<WeatherRefreshButton tripId={10} />);
    await user.click(screen.getByRole('button', { name: 'Refresh weather' }));
    expect(mocks.refreshAllWeather).toHaveBeenCalledWith(10);
    await waitFor(() => expect(client.getQueryData(tripWeatherQueryKey(10))).toEqual(fresh));
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Refreshed the weather for 1 day');
  });

  it('CWR-002: is disabled while refreshing', async () => {
    const user = userEvent.setup();
    let release: (value: unknown[]) => void = () => undefined;
    mocks.refreshAllWeather.mockImplementation(() => new Promise<unknown[]>((resolve) => (release = resolve)));
    withClient(<WeatherRefreshButton tripId={10} />);
    await user.click(screen.getByRole('button', { name: 'Refresh weather' }));
    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled();
    release([]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh weather' })).toBeEnabled());
  });

  it('CWR-003: says when it could not refresh and keeps the old forecast', async () => {
    const user = userEvent.setup();
    mocks.refreshAllWeather.mockRejectedValue(new Error('nope'));
    const { client } = withClient(<WeatherRefreshButton tripId={10} />);
    client.setQueryData(tripWeatherQueryKey(10), [{ id: 9 }]);
    await user.click(screen.getByRole('button', { name: 'Refresh weather' }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Couldn't refresh the weather. Try again."));
    expect(client.getQueryData(tripWeatherQueryKey(10))).toEqual([{ id: 9 }]);
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });
});

describe('Pocket reference weather refresh', () => {
  const panel = (extra: Partial<ChroniclePhasePanelProps> = {}) =>
    withClient(
      <ChroniclePhasePanel
        phase="go"
        tripTimezone="Asia/Tokyo"
        unscheduled={[]}
        savedLinks={[]}
        deadlines={[]}
        totalPhotosCount={0}
        journalCount={0}
        inspectedKey={null}
        inlineInspectKey={null}
        renderInspector={() => null}
        onInspect={vi.fn()}
        onSchedule={vi.fn()}
        days={[]}
        getDayLabel={(day) => day}
        onScheduleOnDay={vi.fn()}
        onAddNoDay={vi.fn()}
        noDayOpen={false}
        onNoDayOpenChange={vi.fn()}
        onUseSavedLink={vi.fn()}
        onImportBooking={vi.fn()}
        onOpenView={vi.fn()}
        onShare={vi.fn()}
        {...extra}
      />
    );

  it('CWR-004: sits next to today weather and refreshes the trip', async () => {
    const user = userEvent.setup();
    mocks.refreshAllWeather.mockResolvedValue([]);
    panel({ tripId: 10, todayWeather: sunny });
    const today = screen.getByTestId('pocket-weather');
    const refresh = screen.getByRole('button', { name: 'Refresh weather' });
    expect(today.parentElement).toContainElement(refresh);
    await user.click(refresh);
    expect(mocks.refreshAllWeather).toHaveBeenCalledWith(10);
  });

  it('CWR-005: stays when there is no forecast, and is absent without a trip', () => {
    const { unmount } = panel({ tripId: 10 });
    expect(screen.queryByTestId('pocket-weather')).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh weather' })).toBeInTheDocument();
    unmount();
    panel({});
    expect(screen.queryByRole('button', { name: 'Refresh weather' })).toBeNull();
  });
});

describe('DayWeather', () => {
  it('CWR-006: puts the refresh beside the day forecast', async () => {
    const user = userEvent.setup();
    mocks.refreshAllWeather.mockResolvedValue([]);
    withClient(<DayWeather tripId={10} weather={sunny} />);
    expect(screen.getByTestId('chronicle-weather-chip')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refresh weather' }));
    expect(mocks.refreshAllWeather).toHaveBeenCalledWith(10);
  });

  it('CWR-007: shows no refresh on a day with no forecast', () => {
    withClient(<DayWeather tripId={10} weather={undefined} />);
    expect(screen.queryByRole('button', { name: 'Refresh weather' })).toBeNull();
  });
});
