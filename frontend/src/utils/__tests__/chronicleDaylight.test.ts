import { describe, expect, it } from 'vitest';
import { buildDaylightMarkers, checkAfterSunset, resolveDayZone } from '../chronicleDaylight';
import type { ChronicleBlock } from '../dayChronicle';
import type { WeatherDisplay } from '../../types/weather';

const DAY = '2026-10-14';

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
    expect(buildDaylightMarkers(undefined, [lunch], 'UTC', DAY)).toEqual([]);
    expect(buildDaylightMarkers(makeWeather(), [], 'UTC', DAY)).toEqual([]);
    expect(
      buildDaylightMarkers(makeWeather({ sunrise: null, sunset: null }), [lunch], 'UTC', DAY)
    ).toEqual([]);
  });

  it('positions sunrise, golden hour (-45m), and sunset chronologically among timed blocks', () => {
    const blocks = [
      makeBlock({ key: 'b1', time: '2026-10-14T08:30:00Z' }),
      makeBlock({ key: 'b2', time: '2026-10-14T16:50:00Z' }),
      makeBlock({ key: 'b3', time: '2026-10-14T19:00:00Z' }),
    ];

    const markers = buildDaylightMarkers(makeWeather(), blocks, 'UTC', DAY);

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

    const markers = buildDaylightMarkers(makeWeather(), blocks, 'UTC', DAY);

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
    const markers = buildDaylightMarkers(weather, [early], 'UTC', '2026-12-20');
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
    const markers = buildDaylightMarkers(weather, [block], 'UTC', '2026-12-20');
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
    const res = checkAfterSunset(hike, weather, 'UTC', DAY);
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
    expect(checkAfterSunset(duskWalk, weather, 'UTC', DAY)).not.toBeNull();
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
    const res = checkAfterSunset(park, weather, 'UTC', DAY);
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
    expect(checkAfterSunset(museum, weather, 'UTC', DAY)).toBeNull();
    expect(checkAfterSunset(food, weather, 'UTC', DAY)).toBeNull();
    expect(checkAfterSunset(allDay, weather, 'UTC', DAY)).toBeNull();
  });

  it('returns null when weather or sunset is missing', () => {
    const hike = makeBlock({ key: 'a1', title: 'Sunset Hike', time: '2026-10-14T20:00:00Z' });
    expect(checkAfterSunset(hike, undefined, 'UTC', DAY)).toBeNull();
    expect(checkAfterSunset(hike, makeWeather({ sunset: null }), 'UTC', DAY)).toBeNull();
  });

  it('omits timezone abbreviations when zones match and includes them when block.timezone differs from tripTimezone', () => {
    const nyWeather = makeWeather({ sunset: '2026-10-14T22:00:00Z' }); // 6:00 PM EDT

    const sameZoneHike = makeBlock({
      key: 'a-same',
      title: 'Evening Trail',
      time: '2026-10-14T22:30:00Z', // 6:30 PM EDT
      timezone: 'America/New_York',
    });
    const sameRes = checkAfterSunset(sameZoneHike, nyWeather, 'America/New_York', DAY);
    expect(sameRes).not.toBeNull();
    expect(sameRes?.sunsetTime).toBe('6:00 PM');
    expect(sameRes?.note).toBe('Sunset is at 6:00 PM. This outdoor stop starts at 6:30 PM.');

    const diffZoneHike = makeBlock({
      key: 'a-diff',
      title: 'Cross-border Trail Hike',
      time: '2026-10-14T22:30:00Z', // 3:30 PM PDT
      timezone: 'America/Los_Angeles',
    });
    const diffRes = checkAfterSunset(diffZoneHike, nyWeather, 'America/New_York', DAY, 'America/New_York');
    expect(diffRes).not.toBeNull();
    expect(diffRes?.sunsetTime).toBe('6:00 PM EDT');
    expect(diffRes?.note).toBe('Sunset is at 6:00 PM EDT. This outdoor stop starts at 3:30 PM PDT.');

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
    const diffEndRes = checkAfterSunset(diffZoneLongHike, nyWeather, 'America/New_York', DAY, 'America/New_York');
    expect(diffEndRes).not.toBeNull();
    expect(diffEndRes?.note).toBe(
      'Sunset is at 6:00 PM EDT. This outdoor stop runs until 4:00 PM PDT, past dark.'
    );
  });
});

describe('daylight on the right date', () => {
  it('ignores a sunrise and sunset stored for another date', () => {
    const stale = makeWeather({
      sunrise: '2026-09-20T06:00:00Z',
      sunset: '2026-09-20T17:30:00Z',
    });
    const hike = makeBlock({ key: 'h', title: 'Ridge Hike', time: '2026-10-14T10:00:00Z' });
    expect(buildDaylightMarkers(stale, [hike], 'UTC', DAY)).toEqual([]);
    expect(checkAfterSunset(hike, stale, 'UTC', DAY)).toBeNull();
  });

  it('keeps the valid half when only one of sunrise and sunset is from another date', () => {
    const mixed = makeWeather({ sunrise: '2026-09-20T06:00:00Z' });
    const early = makeBlock({ key: 'e', time: '2026-10-14T08:00:00Z' });
    const kinds = buildDaylightMarkers(mixed, [early], 'UTC', DAY).map((m) => m.kind);
    expect(kinds).toEqual(['golden-hour', 'sunset']);
  });

  it('decides the date in the zone the day is spent in, not the trip zone', () => {
    // Tokyo Oct 14: sunrise 5:50 AM JST is Oct 13 8:50 PM in New York; sunset 5:40 PM JST is 4:40 AM Oct 14 there.
    const tokyo = makeWeather({
      sunrise: '2026-10-13T20:50:00Z',
      sunset: '2026-10-14T08:40:00Z',
    });
    const walk = makeBlock({
      key: 't1',
      title: 'Shibuya Walk',
      time: '2026-10-14T00:30:00Z', // 9:30 AM JST
      timezone: 'Asia/Tokyo',
    });
    const markers = buildDaylightMarkers(tokyo, [walk], 'America/New_York', DAY);
    expect(markers.map((m) => m.kind)).toEqual(['sunrise', 'golden-hour', 'sunset']);
    expect(markers.every((m) => m.timezone === 'Asia/Tokyo' && m.showZone)).toBe(true);
  });
});

describe('daylight zones', () => {
  it('uses the trip zone, unlabelled, when the day is spent in it', () => {
    const block = makeBlock({ key: 'n', time: '2026-10-14T14:00:00Z', timezone: 'America/New_York' });
    const [golden] = buildDaylightMarkers(makeWeather(), [block], 'America/New_York', DAY);
    expect(golden.timezone).toBe('America/New_York');
    expect(golden.showZone).toBe(false);
  });

  it('picks the zone most of the day is spent in, and the earlier stop wins a tie', () => {
    const tokyo = (key: string, time: string) => makeBlock({ key, time, timezone: 'Asia/Tokyo' });
    const ny = (key: string, time: string) => makeBlock({ key, time, timezone: 'America/New_York' });
    expect(
      resolveDayZone(
        [tokyo('a', '2026-10-14T00:00:00Z'), tokyo('b', '2026-10-14T02:00:00Z'), ny('c', '2026-10-14T20:00:00Z')],
        'America/New_York'
      )
    ).toBe('Asia/Tokyo');
    expect(
      resolveDayZone([tokyo('a', '2026-10-14T00:00:00Z'), ny('c', '2026-10-14T20:00:00Z')], 'America/New_York')
    ).toBe('Asia/Tokyo');
    expect(resolveDayZone([makeBlock({ key: 'x', time: null, allDay: true })], 'America/New_York')).toBe(
      'America/New_York'
    );
  });

  it('tests "starts before 10 AM" in each block own zone', () => {
    // 14:30 UTC is 9:30 AM in New York (EDT is UTC-4: 10:30). Use 13:30Z: 9:30 AM EDT but 10:30 PM JST.
    const weather = makeWeather({
      sunrise: '2026-10-14T10:00:00Z',
      sunset: '2026-10-14T22:00:00Z',
    });
    const nyMorning = makeBlock({ key: 'm', time: '2026-10-14T13:30:00Z', timezone: 'America/New_York' });
    const tokyoLate = makeBlock({ key: 'l', time: '2026-10-14T13:30:00Z', timezone: 'Asia/Tokyo' });
    const has = (b: ChronicleBlock) =>
      buildDaylightMarkers(weather, [b], 'America/New_York', DAY).some((m) => m.kind === 'sunrise');
    expect(has(nyMorning)).toBe(true);
    expect(has(tokyoLate)).toBe(false);
  });

  it('shows the sunset in the day zone, labelled, in the warning note', () => {
    const tokyoWeather = makeWeather({ sunset: '2026-10-14T08:40:00Z' }); // 5:40 PM JST
    const hike = makeBlock({
      key: 'tk',
      title: 'Mount Takao Hike',
      time: '2026-10-14T08:50:00Z', // 5:50 PM JST
      timezone: 'Asia/Tokyo',
    });
    const res = checkAfterSunset(hike, tokyoWeather, 'America/New_York', DAY, 'Asia/Tokyo');
    expect(res?.sunsetTime).toBe('5:40 PM GMT+9');
    expect(res?.note).toBe('Sunset is at 5:40 PM GMT+9. This outdoor stop starts at 5:50 PM GMT+9.');
  });

  it('does not flag a 10 AM Tokyo hike whose row holds a sunset from weeks earlier', () => {
    const stale = makeWeather({ sunset: '2026-09-20T08:40:00Z' });
    const hike = makeBlock({
      key: 'tk2',
      title: 'Mount Takao Hike',
      time: '2026-10-14T01:00:00Z', // 10:00 AM JST
      timezone: 'Asia/Tokyo',
    });
    expect(checkAfterSunset(hike, stale, 'America/New_York', DAY, 'Asia/Tokyo')).toBeNull();
  });
});

describe('end-time test for activities that run overnight', () => {
  const weather = makeWeather({ sunset: '2026-10-14T17:30:00Z' });
  const withEnd = (start: string, endTime: string) =>
    makeBlock({
      key: 'ov',
      title: 'Ridge Hike',
      time: start,
      timezone: 'UTC',
      raw: { name: 'Ridge Hike', notes: null, cost: null, currency: null, start, endTime },
    });

  it('does not say an activity that ends the next morning runs past dark', () => {
    expect(checkAfterSunset(withEnd('2026-10-14T15:00:00Z', '2026-10-15T09:00:00Z'), weather, 'UTC', DAY)).toBeNull();
  });

  it('does not flag a multi-day cruise by its end time', () => {
    expect(checkAfterSunset(withEnd('2026-10-14T10:00:00Z', '2026-10-18T19:00:00Z'), weather, 'UTC', DAY)).toBeNull();
  });

  it('still flags an end in the early hours of the same night', () => {
    const res = checkAfterSunset(withEnd('2026-10-14T15:00:00Z', '2026-10-15T01:00:00Z'), weather, 'UTC', DAY);
    expect(res?.note).toBe('Sunset is at 5:30 PM. This outdoor stop runs until 1:00 AM, past dark.');
  });

  it('still flags an overnight activity that starts near sunset', () => {
    const res = checkAfterSunset(withEnd('2026-10-14T17:45:00Z', '2026-10-15T09:00:00Z'), weather, 'UTC', DAY);
    expect(res?.note).toContain('starts at 5:45 PM');
  });

  it('writes no em dashes in any note', () => {
    const res = checkAfterSunset(withEnd('2026-10-14T17:45:00Z', '2026-10-14T19:00:00Z'), weather, 'UTC', DAY);
    expect(res?.note).not.toMatch(/\u2014/);
  });
});
