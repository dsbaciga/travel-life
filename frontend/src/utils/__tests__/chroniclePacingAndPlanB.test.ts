import { describe, expect, it } from 'vitest';
import { computeDayPacing } from '../chroniclePacing';
import {
  findWeatherSwapSuggestions,
  isInclementWeather,
  isLikelyIndoor,
  isLikelyOutdoor,
  PLAN_B_LINK_NOTE,
} from '../chroniclePlanB';
import type { ChronicleBlock } from '../dayChronicle';
import type { EntityLink } from '../../types/entityLink';
import type { WeatherDisplay } from '../../types/weather';

function makeBlock(overrides: Partial<ChronicleBlock> & { key: string }): ChronicleBlock {
  return {
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Walk',
    subtitle: null,
    notes: null,
    time: '2026-10-14T09:00:00Z',
    timezone: 'UTC',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    ...overrides,
  };
}

describe('computeDayPacing', () => {
  it('returns empty for no itinerary stops', () => {
    const journal = makeBlock({ key: 'j1', entityType: 'journal', lens: 'journal', time: null });
    expect(computeDayPacing([journal]).level).toBe('empty');
  });

  it('classifies a 2-stop, 2-hour day as light', () => {
    const a = makeBlock({
      key: 'a',
      time: '2026-10-14T09:00:00Z',
      raw: { name: 'A', notes: null, cost: null, currency: null, start: '2026-10-14T09:00:00Z', endTime: '2026-10-14T11:00:00Z' },
    });
    const res = computeDayPacing([a]);
    expect(res.level).toBe('light');
    expect(res.scheduledMinutes).toBe(120);
    expect(res.stopCount).toBe(1);
  });

  it('classifies a 6-stop day as packed', () => {
    const stops = Array.from({ length: 6 }, (_, i) =>
      makeBlock({ key: `a${i}`, entityId: i + 1 })
    );
    expect(computeDayPacing(stops).level).toBe('packed');
  });
});

describe('chroniclePlanB', () => {
  const rainy: WeatherDisplay = {
    date: '2026-10-14',
    high: 62,
    low: 54,
    conditions: 'Light Rain',
    icon: 'weatherRain',
    precipitation: 4.5,
    humidity: 80,
    windSpeed: 10,
    locationName: 'Kyoto',
    sunrise: null,
    sunset: null,
  };

  const sunny: WeatherDisplay = {
    ...rainy,
    conditions: 'Clear',
    precipitation: 0,
  };

  it('detects inclement weather by conditions or precipitation', () => {
    expect(isInclementWeather(rainy)).toBe(true);
    expect(isInclementWeather(sunny)).toBe(false);
    expect(isInclementWeather(undefined)).toBe(false);
  });

  it('classifies outdoor and indoor activities', () => {
    const hike = makeBlock({ key: 'o1', title: 'Arashiyama Bamboo Grove Walk' });
    const museum = makeBlock({ key: 'i1', title: 'Kyoto National Museum' });
    expect(isLikelyOutdoor(hike)).toBe(true);
    expect(isLikelyIndoor(museum)).toBe(true);
    expect(isLikelyOutdoor(museum)).toBe(false);
  });

  it('prefers explicit Plan B entity links over heuristics', () => {
    const scheduled = makeBlock({ key: 'a1', entityId: 10, title: 'Morning Stroll' });
    const explicitBackup = makeBlock({ key: 'b1', entityId: 20, title: 'Custom Backup', unscheduled: true });
    const heuristicBackup = makeBlock({ key: 'b2', entityId: 30, title: 'Art Museum', unscheduled: true });
    const link: EntityLink = {
      id: 1,
      tripId: 1,
      sourceType: 'ACTIVITY',
      sourceId: 10,
      targetType: 'ACTIVITY',
      targetId: 20,
      relationship: 'RELATED',
      sortOrder: null,
      notes: PLAN_B_LINK_NOTE,
      createdAt: '2026-10-01T00:00:00Z',
    };

    const suggestions = findWeatherSwapSuggestions({
      dayBlocks: [scheduled],
      unscheduledBlocks: [explicitBackup, heuristicBackup],
      entityLinks: [link],
      weather: rainy,
    });
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].explicit).toBe(true);
    expect(suggestions[0].backup.entityId).toBe(20);
  });

  it('returns empty suggestions on sunny days', () => {
    const hike = makeBlock({ key: 'o1', entityId: 10, title: 'Beach Hike' });
    const museum = makeBlock({ key: 'i1', entityId: 20, title: 'Science Museum', unscheduled: true });
    expect(
      findWeatherSwapSuggestions({
        dayBlocks: [hike],
        unscheduledBlocks: [museum],
        entityLinks: [],
        weather: sunny,
      })
    ).toHaveLength(0);
  });
});
