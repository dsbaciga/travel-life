import { describe, expect, it } from 'vitest';
import type { LocationDto } from '../../types/entities';
import { cityGroupKey, groupTripByCity, placeLabel, type TripCitiesInput } from '../tripCities';

const place = (id: number, name: string, city: string | null, countryCode: string | null = 'FR'): LocationDto =>
  ({ id, tripId: 1, name, city, countryCode, address: null }) as unknown as LocationDto;

const empty = (): TripCitiesInput => ({
  locations: [],
  activities: [],
  lodging: [],
  customItems: [],
  foodLog: [],
  journal: [],
  transportation: [],
  photos: [],
});

const row = <T>(value: Record<string, unknown>): T => value as unknown as T;

describe('groupTripByCity', () => {
  it('CITY-001: orders cities by their earliest dated item, with Other last', () => {
    const input = empty();
    input.locations = [place(1, 'Louvre', 'Paris'), place(2, 'Colosseum', 'Rome', 'IT'), place(3, 'Mystery', null)];
    input.activities = [
      row({ id: 10, locationId: 2, startTime: '2026-05-01T09:00:00.000Z' }),
      row({ id: 11, locationId: 1, startTime: '2026-05-03T09:00:00.000Z' }),
      row({ id: 12, locationId: 3, startTime: '2026-04-01T09:00:00.000Z' }),
    ];
    const groups = groupTripByCity(input);
    expect(groups.map((g) => g.city)).toEqual(['Rome', 'Paris', null]);
    expect(groups[2].key).toBe('|');
  });

  it('CITY-002: groups the same city and country case-insensitively, but not across countries', () => {
    const input = empty();
    input.locations = [
      place(1, 'A', 'Paris'),
      place(2, 'B', 'PARIS'),
      place(3, 'C', 'Paris', 'US'),
      place(4, 'D', '  paris ', 'FR'),
    ];
    const groups = groupTripByCity(input);
    expect(groups).toHaveLength(2);
    const fr = groups.find((g) => g.countryCode === 'FR');
    expect(fr?.places.map((p) => p.place.id).sort()).toEqual([1, 2, 4]);
  });

  it('CITY-003: a place nothing points at is saved and sorts after places with items', () => {
    const input = empty();
    input.locations = [place(1, 'Aaa saved', 'Paris'), place(2, 'Zzz used', 'Paris')];
    input.journal = [row({ id: 5, locationId: 2, date: '2026-05-02T00:00:00.000Z' })];
    const [group] = groupTripByCity(input);
    expect(group.places.map((p) => [p.place.id, p.saved])).toEqual([
      [2, false],
      [1, true],
    ]);
    expect(group.itemCount).toBe(1);
  });

  it('CITY-004: a photo alone makes a place not saved and keeps the oldest four as thumbnails', () => {
    const input = empty();
    input.locations = [place(1, 'Louvre', 'Paris')];
    input.photos = [5, 4, 3, 2, 1].map((n) =>
      row({ id: n, locationId: 1, takenAt: `2026-05-0${n}T10:00:00.000Z` })
    );
    const [group] = groupTripByCity(input);
    expect(group.places[0].saved).toBe(false);
    expect(group.places[0].photoCount).toBe(5);
    expect(group.places[0].photos.map((p) => p.id)).toEqual([1, 2, 3, 4]);
    expect(group.itemCount).toBe(0);
    expect(group.photoCount).toBe(5);
  });

  it('CITY-005: transport counts at the place it leaves (departure) and the one it reaches (arrival)', () => {
    const input = empty();
    input.locations = [place(1, 'Gare du Nord', 'Paris'), place(2, 'Termini', 'Rome', 'IT')];
    input.transportation = [
      row({
        id: 7,
        startLocationId: 1,
        endLocationId: 2,
        scheduledStart: '2026-05-02T08:00:00.000Z',
        scheduledEnd: '2026-05-02T20:00:00.000Z',
      }),
    ];
    const groups = groupTripByCity(input);
    expect(groups.map((g) => [g.city, g.firstDate])).toEqual([
      ['Paris', '2026-05-02T08:00:00.000Z'],
      ['Rome', '2026-05-02T20:00:00.000Z'],
    ]);
    expect(groups[0].places[0].transportation[0].roles).toEqual(['start']);
  });

  it('CITY-006: a round trip to the same place lists the leg once with both roles', () => {
    const input = empty();
    input.locations = [place(1, 'Loop', 'Paris')];
    input.transportation = [
      row({ id: 7, startLocationId: 1, endLocationId: 1, scheduledStart: '2026-05-02T08:00:00.000Z', scheduledEnd: null }),
    ];
    const [group] = groupTripByCity(input);
    expect(group.places[0].transportation).toHaveLength(1);
    expect(group.places[0].transportation[0].roles).toEqual(['start', 'end']);
  });

  it('CITY-007: a dated meal orders by its day; an undated one by its linked activity; never by when it was logged', () => {
    const input = empty();
    input.locations = [place(1, 'Cafe', 'Paris'), place(2, 'Trattoria', 'Rome', 'IT'), place(3, 'Bar', 'Lyon')];
    input.activities = [row({ id: 20, locationId: null, startTime: '2026-05-01T18:00:00.000Z' })];
    input.foodLog = [
      row({ id: 1, locationId: 1, activityId: null, date: '2026-05-05T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' }),
      row({ id: 2, locationId: 2, activityId: 20, date: null, createdAt: '2026-09-01T00:00:00.000Z' }),
      row({ id: 3, locationId: 3, activityId: null, date: null, createdAt: '2026-01-01T00:00:00.000Z' }),
    ];
    const groups = groupTripByCity(input);
    expect(groups.map((g) => g.city)).toEqual(['Rome', 'Paris', 'Lyon']);
    expect(groups[2].firstDate).toBeNull();
  });

  it('CITY-008: items with a local place id (created offline) resolve to the place', () => {
    const input = empty();
    input.locations = [{ ...place(1, 'New', 'Paris'), id: 'local_abc' } as unknown as LocationDto];
    input.activities = [row({ id: 'local_x', locationId: 'local_abc', startTime: '2026-05-01T09:00:00.000Z' })];
    const [group] = groupTripByCity(input);
    expect(group.places[0].activities).toHaveLength(1);
  });

  it('CITY-009: a place with no city ignores its country and joins Other', () => {
    const input = empty();
    input.locations = [place(1, 'A', null, 'FR'), place(2, 'B', '   ', 'IT')];
    const groups = groupTripByCity(input);
    expect(groups).toHaveLength(1);
    expect(groups[0].city).toBeNull();
    expect(groups[0].countryCode).toBeNull();
  });
});

describe('cityGroupKey and placeLabel', () => {
  it('CITY-010: keys on country plus lower-case city; labels read "name · city"', () => {
    expect(cityGroupKey('Paris', 'fr')).toBe('FR|paris');
    expect(cityGroupKey(null, 'FR')).toBe('|');
    expect(placeLabel({ name: 'Louvre', city: ' Paris ' })).toBe('Louvre · Paris');
    expect(placeLabel({ name: 'Louvre', city: null })).toBe('Louvre');
  });
});
