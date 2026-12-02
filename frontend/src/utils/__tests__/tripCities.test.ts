import { describe, it, expect } from 'vitest';
import { buildPlaceItemGroups, cityHeading, splitPlaces, OTHER_CITY_LABEL } from '../tripCities';
import type { TripCityGroup, TripCityPlace } from '../../types/tripCities';

const resolveTz = (...candidates: Array<string | null | undefined>) => candidates.find(Boolean) ?? 'UTC';

const place = (over: Partial<TripCityPlace> = {}): TripCityPlace => ({
  place: {
    id: 1,
    parentId: null,
    name: 'Somewhere',
    address: null,
    city: 'Lisbon',
    countryCode: 'PT',
    latitude: null,
    longitude: null,
    categoryId: null,
    isFavorite: false,
    excludeFromMap: false,
  },
  saved: false,
  firstDate: null,
  activities: [],
  lodgings: [],
  customItems: [],
  foodLogEntries: [],
  journalEntries: [],
  transportation: [],
  photoCount: 0,
  photoIds: [],
  ...over,
});

describe('buildPlaceItemGroups', () => {
  it('orders groups stays, activities, meals, transport, custom, journal and skips empty ones', () => {
    const groups = buildPlaceItemGroups(
      place({
        journalEntries: [{ id: 1, title: null, date: '2026-06-02', entryType: 'daily', mood: 'happy' }],
        activities: [
          { id: 2, name: 'Walk', category: null, allDay: true, startTime: '2026-06-02T10:00:00.000Z', endTime: null, timezone: 'Europe/Lisbon' },
        ],
        lodgings: [
          { id: 3, name: 'Hotel', type: 'hotel', checkInDate: '2026-06-01T14:00:00.000Z', checkOutDate: '2026-06-03T10:00:00.000Z', timezone: 'Europe/Lisbon' },
        ],
      }),
      'Europe/Lisbon',
      resolveTz
    );
    expect(groups.map((g) => g.label)).toEqual(['Stays', 'Activities', 'Journal']);
    expect(groups[2].rows[0]).toMatchObject({ title: 'Journal entry', detail: 'happy' });
  });

  it('sorts each group by date with undated items last', () => {
    const [group] = buildPlaceItemGroups(
      place({
        foodLogEntries: [
          { id: 1, restaurantName: 'B', dish: '', rating: 0, activityId: null, date: null, createdAt: '2026-06-01T00:00:00.000Z' },
          { id: 2, restaurantName: 'A', dish: '', rating: 0, activityId: null, date: '2026-06-03', createdAt: '2026-06-01T00:00:00.000Z' },
          { id: 3, restaurantName: 'C', dish: '', rating: 0, activityId: null, date: '2026-06-02', createdAt: '2026-06-01T00:00:00.000Z' },
        ],
      }),
      null,
      resolveTz
    );
    expect(group.rows.map((r) => r.title)).toEqual(['C', 'A', 'B']);
    expect(group.rows[2]).toMatchObject({ when: null, dayKey: null });
  });

  it('shows an activity on the day it falls on in its own timezone, not the UTC day', () => {
    const [group] = buildPlaceItemGroups(
      place({
        activities: [
          { id: 1, name: 'Night market', category: null, allDay: false, startTime: '2026-06-02T22:00:00.000Z', endTime: null, timezone: 'Asia/Tokyo' },
        ],
      }),
      'Europe/Lisbon',
      resolveTz
    );
    // 22:00 UTC is 7:00 AM on June 3 in Tokyo.
    expect(group.rows[0]).toMatchObject({ dayKey: '2026-06-03', when: 'Jun 3, 7:00 AM' });
  });

  it('falls back to the trip timezone when the item has none', () => {
    const [group] = buildPlaceItemGroups(
      place({
        activities: [
          { id: 1, name: 'Dinner', category: null, allDay: false, startTime: '2026-06-02T23:30:00.000Z', endTime: null, timezone: null },
        ],
      }),
      'Europe/Lisbon',
      resolveTz
    );
    expect(group.rows[0].dayKey).toBe('2026-06-03');
  });

  it('gives a transport leg one row per end that is at the place', () => {
    const [group] = buildPlaceItemGroups(
      place({
        transportation: [
          {
            id: 9,
            type: 'train',
            roles: ['start', 'end'],
            startLocationText: 'Lisbon',
            endLocationText: 'Lisbon',
            scheduledStart: '2026-06-02T08:00:00.000Z',
            scheduledEnd: '2026-06-02T11:00:00.000Z',
            startTimezone: 'Europe/Lisbon',
            endTimezone: 'Europe/Lisbon',
            status: 'confirmed',
          },
        ],
      }),
      null,
      resolveTz
    );
    expect(group.rows).toHaveLength(2);
    expect(group.rows[0].when).toMatch(/^Departs Jun 2, 9:00 AM/);
    expect(group.rows[1].when).toMatch(/^Arrives Jun 2, 12:00 PM/);
    expect(group.rows[0].title).toBe('Train: Lisbon to Lisbon');
  });
});

describe('city helpers', () => {
  const group = (city: string | null, places: TripCityPlace[]): TripCityGroup => ({
    key: city ?? '|',
    city,
    countryCode: null,
    firstDate: null,
    itemCount: 0,
    photoCount: 0,
    places,
  });

  it('names the group with no city "Other places"', () => {
    expect(cityHeading(group(null, []))).toBe(OTHER_CITY_LABEL);
    expect(cityHeading(group('Porto', []))).toBe('Porto');
  });

  it('splits places that have items from saved ones', () => {
    const used = place({ saved: false });
    const saved = place({ saved: true });
    expect(splitPlaces(group('Porto', [used, saved]))).toEqual({ used: [used], saved: [saved] });
  });
});
