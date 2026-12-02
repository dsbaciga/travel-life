import { describe, it, expect } from 'vitest';
import {
  buildWeatherByDay,
  hasWeatherTemperature,
  nextUpcomingFlight,
  weatherForChronicleDays,
  weatherSummary,
} from '../chronicleWeather';
import type { WeatherData } from '../../types/weather';
import type { FlightTracking, Transportation } from '../../types/transportation';

function weather(date: string, extra: Partial<WeatherData> = {}): WeatherData {
  return {
    id: 1,
    tripId: 10,
    locationId: null,
    date,
    temperatureHigh: 70,
    temperatureLow: 55,
    conditions: 'Partly cloudy',
    precipitation: null,
    humidity: null,
    windSpeed: null,
    sunrise: null,
    sunset: null,
    fetchedAt: '2027-03-01T00:00:00.000Z',
    createdAt: '2027-03-01T00:00:00.000Z',
    ...extra,
  };
}

function flight(
  id: number,
  departureTime: string,
  status: FlightTracking['status'] | 'none' = 'none',
  type = 'flight'
): Transportation {
  return {
    id,
    type,
    departureTime,
    flightTracking: status === 'none' ? null : ({ status } as FlightTracking),
  } as unknown as Transportation;
}

describe('buildWeatherByDay', () => {
  it('lands each forecast on its calendar day, from a plain date or an ISO midnight', () => {
    const byDay = buildWeatherByDay([
      weather('2027-03-01'),
      weather('2027-03-02T00:00:00.000Z', { temperatureHigh: 64 }),
    ]);
    expect(Object.keys(byDay)).toHaveLength(2);
    const days = weatherForChronicleDays(byDay, ['2027-03-01', '2027-03-02']);
    expect(days['2027-03-02'].high).toBe(64);
    expect(days['2027-03-01'].icon).toBe('weatherPartlyCloudy');
  });

  it('does not slide a UTC-midnight date onto the evening before', () => {
    const byDay = buildWeatherByDay([weather('2027-03-05T00:00:00.000Z')]);
    const days = weatherForChronicleDays(byDay, ['2027-03-04', '2027-03-05']);
    expect(days['2027-03-05']).toBeDefined();
    expect(days['2027-03-04']).toBeUndefined();
  });

  it('copes with nothing, and skips entries without a usable date', () => {
    expect(buildWeatherByDay(undefined)).toEqual({});
    expect(buildWeatherByDay(null)).toEqual({});
    expect(buildWeatherByDay([weather(''), weather('not-a-date')])).toEqual({});
  });
});

describe('weatherForChronicleDays', () => {
  it('leaves out days with no forecast', () => {
    const byDay = buildWeatherByDay([weather('2027-03-02')]);
    expect(Object.keys(weatherForChronicleDays(byDay, ['2027-03-01', '2027-03-02', '2027-03-03']))).toEqual([
      '2027-03-02',
    ]);
  });
});

describe('hasWeatherTemperature', () => {
  it('needs at least a high or a low', () => {
    const day = weatherForChronicleDays(buildWeatherByDay([weather('2027-03-01')]), ['2027-03-01'])['2027-03-01'];
    expect(hasWeatherTemperature(day)).toBe(true);
    expect(hasWeatherTemperature({ ...day, high: null })).toBe(true);
    expect(hasWeatherTemperature({ ...day, high: null, low: null })).toBe(false);
    expect(hasWeatherTemperature(undefined)).toBe(false);
  });
});

describe('weatherSummary', () => {
  const dayOf = (extra: Partial<WeatherData>) =>
    weatherForChronicleDays(buildWeatherByDay([weather('2027-03-01', extra)]), ['2027-03-01'])['2027-03-01'];

  it('reads out conditions, temperatures and rain', () => {
    expect(weatherSummary(dayOf({ precipitation: 2 }), (t) => `${t}°`)).toBe(
      'Partly cloudy, high 70°, low 55°, 2.0mm (0.08") precipitation'
    );
  });

  it('leaves out what is missing', () => {
    expect(weatherSummary(dayOf({ conditions: null, temperatureLow: null }), (t) => `${t}°`)).toBe('high 70°');
  });
});

describe('nextUpcomingFlight', () => {
  const now = new Date('2027-03-02T12:00:00.000Z');

  it('picks the earliest flight that has not left', () => {
    const next = nextUpcomingFlight(
      [
        flight(1, '2027-03-05T09:00:00.000Z'),
        flight(2, '2027-03-03T09:00:00.000Z'),
        flight(3, '2027-03-01T09:00:00.000Z'),
      ],
      now
    );
    expect(next?.id).toBe(2);
  });

  it('skips landed and cancelled flights and anything that is not a flight', () => {
    const next = nextUpcomingFlight(
      [
        flight(1, '2027-03-03T09:00:00.000Z', 'cancelled'),
        flight(2, '2027-03-03T10:00:00.000Z', 'landed'),
        flight(3, '2027-03-03T11:00:00.000Z', 'none', 'train'),
        flight(4, '2027-03-04T09:00:00.000Z', 'scheduled'),
      ],
      now
    );
    expect(next?.id).toBe(4);
  });

  it('keeps a flight that is in the air', () => {
    expect(nextUpcomingFlight([flight(1, '2027-03-02T10:00:00.000Z', 'active')], now)?.id).toBe(1);
    expect(nextUpcomingFlight([flight(1, '2027-03-02T10:00:00.000Z', 'scheduled')], now)).toBeNull();
  });

  it('is null when there are no flights', () => {
    expect(nextUpcomingFlight([], now)).toBeNull();
  });
});
