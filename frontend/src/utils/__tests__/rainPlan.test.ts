import { describe, it, expect } from 'vitest';
import type { Activity } from '../../types/activity';
import type { WeatherDisplay } from '../../types/weather';
import { findRainHint, isDryDay, isOutdoorCategory, isRainLikely, outdoorActivityCounts } from '../rainPlan';

const wx = (over: Partial<WeatherDisplay> = {}): WeatherDisplay => ({
  date: '2027-03-01',
  high: 60,
  low: 50,
  conditions: 'Clear sky',
  icon: 'weatherClear',
  precipitation: 0,
  humidity: null,
  windSpeed: null,
  sunrise: null,
  sunset: null,
  ...over,
});

describe('isOutdoorCategory', () => {
  it('counts clearly outdoor categories only', () => {
    expect(isOutdoorCategory('Adventure')).toBe(true);
    expect(isOutdoorCategory(' sports ')).toBe(true);
    expect(isOutdoorCategory('Sightseeing')).toBe(false); // could be a museum
    expect(isOutdoorCategory('Tour')).toBe(false);
    expect(isOutdoorCategory('Dining')).toBe(false);
    expect(isOutdoorCategory('Fishing trip')).toBe(false); // unknown means not outdoor
    expect(isOutdoorCategory(null)).toBe(false);
  });
});

describe('isRainLikely and isDryDay', () => {
  it('reads rain from the summary or from heavy precipitation', () => {
    expect(isRainLikely(wx({ conditions: 'Light rain' }))).toBe(true);
    expect(isRainLikely(wx({ conditions: 'Thunderstorm' }))).toBe(true);
    expect(isRainLikely(wx({ precipitation: 8 }))).toBe(true);
    expect(isRainLikely(wx({ precipitation: 2 }))).toBe(false);
    expect(isRainLikely(undefined)).toBe(false);
  });

  it('calls a day dry only with a forecast that shows no rain', () => {
    expect(isDryDay(wx())).toBe(true);
    expect(isDryDay(wx({ precipitation: null }))).toBe(true);
    expect(isDryDay(wx({ precipitation: 2 }))).toBe(false);
    expect(isDryDay(wx({ conditions: 'Showers' }))).toBe(false);
    expect(isDryDay(wx({ conditions: null, high: null, low: null }))).toBe(false);
    expect(isDryDay(undefined)).toBe(false);
  });
});

describe('outdoorActivityCounts', () => {
  const activity = (over: Partial<Activity>): Activity => ({ id: 1, category: 'Adventure', startTime: '2027-03-03T10:00:00.000Z', timezone: null, ...over }) as Activity;
  it('counts outdoor activities per day in the resolved zone', () => {
    const counts = outdoorActivityCounts(
      [
        activity({ id: 1 }),
        activity({ id: 2, category: 'Dining' }),
        activity({ id: 3, startTime: null }),
        // 23:00 UTC on the 3rd is already the 4th in Tokyo
        activity({ id: 4, startTime: '2027-03-03T23:00:00.000Z' }),
      ],
      () => 'Asia/Tokyo'
    );
    expect(Object.fromEntries(counts)).toEqual({ '2027-03-03': 1, '2027-03-04': 1 });
  });
});

describe('findRainHint', () => {
  const days = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05'];
  const base = {
    days,
    todayKey: '2027-03-01',
    weatherByDay: {
      '2027-03-03': wx({ conditions: 'Rain' }),
      '2027-03-04': wx({ conditions: 'Cloudy', precipitation: 3 }),
      '2027-03-05': wx(),
    },
    outdoorCounts: new Map([['2027-03-03', 2]]),
    dismissed: new Set<string>(),
  };

  it('points at the rainy day and the dry one', () => {
    expect(findRainHint(base)).toEqual({ rainDay: '2027-03-03', outdoorCount: 2, dryDay: '2027-03-05' });
  });

  it('says nothing for a day with no outdoor plans, a past day, or a dismissed one', () => {
    expect(findRainHint({ ...base, outdoorCounts: new Map() })).toBeNull();
    expect(findRainHint({ ...base, todayKey: '2027-03-03' })).toBeNull();
    expect(findRainHint({ ...base, dismissed: new Set(['2027-03-03']) })).toBeNull();
    expect(findRainHint({ ...base, todayKey: null })).toBeNull();
  });

  it('still warns when no day looks dry', () => {
    expect(findRainHint({ ...base, weatherByDay: { '2027-03-03': wx({ conditions: 'Rain' }) } })).toMatchObject({
      rainDay: '2027-03-03',
      dryDay: null,
    });
  });
});
