import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Activity } from '../../../types/activity';
import type { WeatherDisplay } from '../../../types/weather';
import ChronicleRainNotice from '../ChronicleRainNotice';

const wx = (over: Partial<WeatherDisplay>): WeatherDisplay => ({
  date: '', high: 60, low: 50, conditions: 'Clear sky', icon: 'weatherClear', precipitation: 0,
  humidity: null, windSpeed: null, sunrise: null, sunset: null, ...over,
});
const days = ['2027-03-01', '2027-03-02', '2027-03-03'];
const activities = [{ id: 1, category: 'Adventure', startTime: '2027-03-02T10:00:00.000Z', timezone: null }] as Activity[];
const label = (d: string) => `Day ${days.indexOf(d) + 1}`;

const renderNotice = (over: Partial<Parameters<typeof ChronicleRainNotice>[0]> = {}) => {
  const onGoToDay = vi.fn();
  render(
    <ChronicleRainNotice
      tripId={5}
      days={days}
      todayKey="2027-03-01"
      weatherByDay={{ '2027-03-02': wx({ conditions: 'Rain' }), '2027-03-03': wx({}) }}
      activities={activities}
      resolveEntityTz={() => 'UTC'}
      getDayLabel={label}
      onGoToDay={onGoToDay}
      {...over}
    />
  );
  return { onGoToDay };
};

describe('ChronicleRainNotice', () => {
  beforeEach(() => {
    // The global setup stubs sessionStorage with no-ops; this one keeps what is written.
    const data = new Map<string, string>();
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, String(v)),
        removeItem: (k: string) => void data.delete(k),
        clear: () => data.clear(),
      },
    });
  });

  it('names the rainy day and the dry one, and goes to the dry day', async () => {
    const { onGoToDay } = renderNotice();
    expect(screen.getByTestId('rain-notice')).toHaveTextContent('Rain likely on Day 2. Day 3 looks dry.');
    await userEvent.click(screen.getByRole('button', { name: 'Go to Day 3' }));
    expect(onGoToDay).toHaveBeenCalledWith('2027-03-03');
  });

  it('can be dismissed, and stays dismissed on the next visit', async () => {
    renderNotice();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('rain-notice')).not.toBeInTheDocument();
    cleanup();
    renderNotice();
    expect(screen.queryByTestId('rain-notice')).not.toBeInTheDocument();
  });

  it('has no swap action: it only points at the dry day', () => {
    renderNotice();
    expect(screen.queryByRole('button', { name: /swap/i })).not.toBeInTheDocument();
  });

  it('is absent when the rainy day has no outdoor plan', () => {
    renderNotice({ activities: [{ ...activities[0], category: 'Dining' } as Activity] });
    expect(screen.queryByTestId('rain-notice')).not.toBeInTheDocument();
  });

  it('omits the dry-day link when no day looks dry', () => {
    renderNotice({ weatherByDay: { '2027-03-02': wx({ conditions: 'Rain' }) } });
    expect(screen.getByTestId('rain-notice')).toHaveTextContent('Rain likely on Day 2.');
    expect(screen.queryByRole('button', { name: /Go to/ })).not.toBeInTheDocument();
  });

  it('stays quiet for a day a swap banner speaks for, and points at the next rainy day instead', () => {
    renderNotice({ skipDays: new Set(['2027-03-02']) });
    expect(screen.queryByTestId('rain-notice')).not.toBeInTheDocument();
    cleanup();
    renderNotice({
      skipDays: new Set(['2027-03-02']),
      weatherByDay: { '2027-03-02': wx({ conditions: 'Rain' }), '2027-03-03': wx({ conditions: 'Rain' }) },
      activities: [...activities, { id: 2, category: 'Adventure', startTime: '2027-03-03T10:00:00.000Z', timezone: null } as Activity],
    });
    expect(screen.getByTestId('rain-notice')).toHaveTextContent('Rain likely on Day 3.');
  });

  it('shows as before when no day is skipped', () => {
    renderNotice({ skipDays: new Set() });
    expect(screen.getByTestId('rain-notice')).toHaveTextContent('Rain likely on Day 2.');
  });
});
