import { describe, expect, it } from 'vitest';
import { buildDaylightMarkers, checkAfterSunset } from '../chronicleDaylight';
import type { ChronicleBlock } from '../dayChronicle';
import type { WeatherDisplay } from '../../types/weather';

function makeWeather(overrides: Partial<WeatherDisplay> = {}): WeatherDisplay {
  return {
    date: '2026-10-14',
    high: 21,
    low: 12,
    conditions: 'Clear',
    icon: 'weatherClear',
    precipitation: 0,
    humidity: 50,
    windSpeed: 8,
    locationName: 'Kyoto',
    sunrise: '2026-10-14T06:00:00Z',
    sunset: '2026-10-14T17:30:00Z',
    ...overrides,
  };
}

function makeBlock(overrides: Partial<ChronicleBlock> & { key: string }): ChronicleBlock {
  return {
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Walk',
    subtitle: null,
    notes: null,
    time: '2026-10-14T12:00:00Z',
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

describe('buildDaylightMarkers', () => {
  it('returns empty array when weather is missing or day has no timed blocks', () => {
    const lunch = makeBlock({ key: 'lunch' });
    expect(buildDaylightMarkers(undefined, [lunch], 'UTC')).toEqual([]);
    expect(buildDaylightMarkers(makeWeather(), [], 'UTC')).toEqual([]);
    expect(
      buildDaylightMarkers(makeWeather({ sunrise: null, sunset: null }), [lunch], 'UTC')
    ).toEqual([]);
  });

  it('positions sunrise, golden hour (-45m), and sunset chronologically among timed blocks', () => {
    const blocks = [
      makeBlock({ key: 'b1', time: '2026-10-14T08:30:00Z' }),
      makeBlock({ key: 'b2', time: '2026-10-14T16:50:00Z' }),
      makeBlock({ key: 'b3', time: '2026-10-14T19:00:00Z' }),
    ];

    const markers = buildDaylightMarkers(makeWeather(), blocks, 'UTC');

    expect(markers.map((m) => [m.kind, m.insertBeforeIndex])).toEqual([
      ['sunrise', 0],
      ['golden-hour', 1], // 16:45 UTC is before 16:50 UTC (index 1)
      ['sunset', 2], // 17:30 UTC is before 19:00 UTC (index 2)
    ]);
  });

  it('hides sunrise when the earliest timed block starts at or after 10:00 AM', () => {
    const blocks = [
      makeBlock({ key: 'b1', time: '2026-10-14T10:30:00Z' }),
      makeBlock({ key: 'b2', time: '2026-10-14T14:00:00Z' }),
    ];

    const markers = buildDaylightMarkers(makeWeather(), blocks, 'UTC');

    expect(markers.map((m) => [m.kind, m.insertBeforeIndex])).toEqual([
      ['golden-hour', 2],
      ['sunset', 2],
    ]);
  });

  it('shows sunrise when a block starts before sunrise even in high-latitude late sunrise', () => {
    const weather = makeWeather({
      sunrise: '2026-12-20T10:30:00Z',
      sunset: '2026-12-20T15:00:00Z',
    });
    const early = makeBlock({ key: 'b1', time: '2026-12-20T10:15:00Z' });
    const markers = buildDaylightMarkers(weather, [early], 'UTC');
    expect(markers.map((m) => [m.kind, m.insertBeforeIndex])).toEqual([
      ['sunrise', 1],
      ['golden-hour', 1],
      ['sunset', 1],
    ]);
  });

  it('skips golden-hour when daylight span is <= 90 minutes', () => {
    const weather = makeWeather({
      sunrise: '2026-12-20T11:00:00Z',
      sunset: '2026-12-20T12:15:00Z',
    });
    const block = makeBlock({ key: 'b1', time: '2026-12-20T09:00:00Z' });
    const markers = buildDaylightMarkers(weather, [block], 'UTC');
    expect(markers.map((m) => m.kind)).toEqual(['sunrise', 'sunset']);
  });
});

describe('checkAfterSunset', () => {
  const weather = makeWeather({ sunset: '2026-10-14T16:48:00Z' });

  it('flags outdoor activities starting after or within 10 minutes before sunset', () => {
    const hike = makeBlock({
      key: 'a1',
      title: 'Arashiyama Hike',
      time: '2026-10-14T17:30:00Z',
      timezone: 'UTC',
    });
    const res = checkAfterSunset(hike, weather, 'UTC');
    expect(res).not.toBeNull();
    expect(res?.label).toBe('After sunset');
    expect(res?.note).toContain('4:48 PM');
    expect(res?.note).toContain('5:30 PM');

    const duskWalk = makeBlock({
      key: 'a2',
      title: 'Coastal trail walk',
      time: '2026-10-14T16:40:00Z',
      timezone: 'UTC',
    });
    expect(checkAfterSunset(duskWalk, weather, 'UTC')).not.toBeNull();
  });

  it('flags outdoor activities whose endTime runs >30 minutes past sunset', () => {
    const park = makeBlock({
      key: 'a3',
      title: 'National Park loop',
      time: '2026-10-14T15:00:00Z',
      timezone: 'UTC',
      raw: {
        name: 'National Park loop',
        notes: null,
        cost: null,
        currency: null,
        start: '2026-10-14T15:00:00Z',
        endTime: '2026-10-14T17:30:00Z',
      },
    });
    const res = checkAfterSunset(park, weather, 'UTC');
    expect(res).not.toBeNull();
    expect(res?.note).toContain('past dark');
  });

  it('ignores indoor activities, non-activity blocks, and all-day blocks', () => {
    const museum = makeBlock({
      key: 'a4',
      title: 'Night Museum Tour',
      time: '2026-10-14T19:00:00Z',
    });
    const food = makeBlock({
      key: 'f1',
      entityType: 'food',
      lens: 'food',
      title: 'Outdoor Garden Ramen',
      time: '2026-10-14T20:00:00Z',
    });
    const allDay = makeBlock({
      key: 'a5',
      title: 'Botanical Garden',
      allDay: true,
      time: null,
    });
    expect(checkAfterSunset(museum, weather, 'UTC')).toBeNull();
    expect(checkAfterSunset(food, weather, 'UTC')).toBeNull();
    expect(checkAfterSunset(allDay, weather, 'UTC')).toBeNull();
  });

  it('returns null when weather or sunset is missing', () => {
    const hike = makeBlock({ key: 'a1', title: 'Sunset Hike', time: '2026-10-14T20:00:00Z' });
    expect(checkAfterSunset(hike, undefined, 'UTC')).toBeNull();
    expect(checkAfterSunset(hike, makeWeather({ sunset: null }), 'UTC')).toBeNull();
  });

  it('omits timezone abbreviations when zones match and includes them when block.timezone differs from tripTimezone', () => {
    const nyWeather = makeWeather({ sunset: '2026-10-14T22:00:00Z' }); // 6:00 PM EDT

    const sameZoneHike = makeBlock({
      key: 'a-same',
      title: 'Evening Trail',
      time: '2026-10-14T22:30:00Z', // 6:30 PM EDT
      timezone: 'America/New_York',
    });
    const sameRes = checkAfterSunset(sameZoneHike, nyWeather, 'America/New_York');
    expect(sameRes).not.toBeNull();
    expect(sameRes?.sunsetTime).toBe('6:00 PM');
    expect(sameRes?.note).toBe('Sunset is at 6:00 PM — this outdoor stop starts at 6:30 PM.');

    const diffZoneHike = makeBlock({
      key: 'a-diff',
      title: 'Cross-border Trail Hike',
      time: '2026-10-14T22:30:00Z', // 3:30 PM PDT
      timezone: 'America/Los_Angeles',
    });
    const diffRes = checkAfterSunset(diffZoneHike, nyWeather, 'America/New_York');
    expect(diffRes).not.toBeNull();
    expect(diffRes?.sunsetTime).toBe('6:00 PM EDT');
    expect(diffRes?.note).toBe('Sunset is at 6:00 PM EDT — this outdoor stop starts at 3:30 PM PDT.');

    const diffZoneLongHike = makeBlock({
      key: 'a-diff-end',
      title: 'Canyon Trail Loop',
      time: '2026-10-14T20:00:00Z', // 1:00 PM PDT
      timezone: 'America/Los_Angeles',
      raw: {
        name: 'Canyon Trail Loop',
        notes: null,
        cost: null,
        currency: null,
        start: '2026-10-14T20:00:00Z',
        endTime: '2026-10-14T23:00:00Z', // 4:00 PM PDT
      },
    });
    const diffEndRes = checkAfterSunset(diffZoneLongHike, nyWeather, 'America/New_York');
    expect(diffEndRes).not.toBeNull();
    expect(diffEndRes?.note).toBe(
      'Sunset is at 6:00 PM EDT — this outdoor stop runs until 4:00 PM PDT, past dark.'
    );
  });
});
