/**
 * tripCities.service tests: grouping places by city, item placement, ordering, saved flag.
 */

const mockPrisma = {
  location: { findMany: jest.fn() },
  activity: { findMany: jest.fn() },
  lodging: { findMany: jest.fn() },
  customItem: { findMany: jest.fn() },
  foodLogEntry: { findMany: jest.fn() },
  journalEntry: { findMany: jest.fn() },
  transportation: { findMany: jest.fn() },
  photo: { findMany: jest.fn() },
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockVerifyTrip = jest.fn();
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: (...args: unknown[]) => mockVerifyTrip(...args),
}));

import tripCitiesService, { buildTripCities, type TripCitiesInput } from '../tripCities.service';
import { AppError } from '../../errors/errors';

const place = (id: number, name: string, city: string | null, countryCode: string | null = null) => ({
  id,
  parentId: null,
  name,
  address: null,
  city,
  countryCode,
  latitude: null,
  longitude: null,
  categoryId: null,
  isFavorite: false,
  excludeFromMap: false,
});

const empty = (): TripCitiesInput => ({
  locations: [],
  activities: [],
  lodgings: [],
  customItems: [],
  foodLogEntries: [],
  journalEntries: [],
  transportation: [],
  photos: [],
});

const activity = (id: number, locationId: number | null, startTime: string | null) => ({
  id,
  locationId,
  name: `Activity ${id}`,
  category: null,
  allDay: false,
  startTime,
  endTime: null,
  timezone: null,
});

describe('buildTripCities', () => {
  it('returns no groups for a trip without places', () => {
    expect(buildTripCities(empty())).toEqual({ cities: [] });
  });

  it('orders cities by their earliest dated item, not by name or id', () => {
    const input = empty();
    input.locations = [place(1, 'Louvre', 'Paris', 'FR'), place(2, 'Colosseum', 'Rome', 'IT')];
    input.activities = [
      activity(10, 1, '2026-06-05T10:00:00Z'),
      activity(11, 2, '2026-06-01T10:00:00Z'),
    ];

    const { cities } = buildTripCities(input);

    expect(cities.map((c) => c.city)).toEqual(['Rome', 'Paris']);
    expect(cities[0].firstDate).toBe('2026-06-01T10:00:00.000Z');
  });

  it('uses lodging check-in, journal day, transport departure and photo time for ordering', () => {
    const input = empty();
    input.locations = [place(1, 'A', 'Alpha'), place(2, 'B', 'Beta'), place(3, 'C', 'Gamma'), place(4, 'D', 'Delta')];
    input.lodgings = [
      { id: 1, locationId: 4, name: 'Hotel', type: 'hotel', checkInDate: '2026-06-04T14:00:00Z', checkOutDate: '2026-06-06T10:00:00Z', timezone: null },
    ];
    input.journalEntries = [{ id: 1, locationId: 3, title: 'Day', date: '2026-06-03T00:00:00Z', entryType: 'daily', mood: null }];
    input.photos = [{ id: 1, locationId: 2, takenAt: '2026-06-02T09:00:00Z' }];
    input.transportation = [
      {
        id: 1, type: 'train', startLocationId: 1, endLocationId: null, startLocationText: null, endLocationText: null,
        scheduledStart: '2026-06-01T08:00:00Z', scheduledEnd: null, startTimezone: null, endTimezone: null, status: 'scheduled',
      },
    ];

    expect(buildTripCities(input).cities.map((c) => c.city)).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
  });

  it('puts the unknown-city group last and flags it with a null city', () => {
    const input = empty();
    input.locations = [place(1, 'Somewhere', null), place(2, 'Louvre', 'Paris', 'FR')];
    input.activities = [activity(1, 1, '2026-01-01T00:00:00Z'), activity(2, 2, '2026-12-01T00:00:00Z')];

    const { cities } = buildTripCities(input);

    expect(cities.map((c) => c.city)).toEqual(['Paris', null]);
    expect(cities[1].countryCode).toBeNull();
    expect(cities[1].places[0].place.name).toBe('Somewhere');
  });

  it('puts cities with no dated items after dated ones, by name', () => {
    const input = empty();
    input.locations = [place(1, 'Zed', 'Zurich'), place(2, 'Abe', 'Athens'), place(3, 'Dated', 'Berlin')];
    input.activities = [activity(1, 3, '2026-03-01T00:00:00Z')];

    expect(buildTripCities(input).cities.map((c) => c.city)).toEqual(['Berlin', 'Athens', 'Zurich']);
  });

  it('groups the same city case-insensitively but keeps different countries apart', () => {
    const input = empty();
    input.locations = [
      place(1, 'A', 'Paris', 'FR'),
      place(2, 'B', 'paris', 'FR'),
      place(3, 'C', 'Paris', 'US'),
    ];

    const { cities } = buildTripCities(input);

    expect(cities).toHaveLength(2);
    expect(cities.find((c) => c.countryCode === 'FR')?.places).toHaveLength(2);
  });

  it('flags places nothing points at as saved and lists them after places with items', () => {
    const input = empty();
    input.locations = [place(1, 'Saved cafe', 'Paris'), place(2, 'Louvre', 'Paris')];
    input.activities = [activity(1, 2, '2026-06-01T10:00:00Z')];

    const [paris] = buildTripCities(input).cities;

    expect(paris.places.map((p) => [p.place.name, p.saved])).toEqual([
      ['Louvre', false],
      ['Saved cafe', true],
    ]);
    expect(paris.itemCount).toBe(1);
  });

  it('counts a photo as pointing at a place, keeps four thumbnails oldest first', () => {
    const input = empty();
    input.locations = [place(1, 'Beach', 'Nice')];
    input.photos = [6, 5, 4, 3, 2, 1].map((id) => ({
      id,
      locationId: 1,
      takenAt: `2026-06-0${id}T10:00:00Z`,
    }));

    const [nice] = buildTripCities(input).cities;
    const beach = nice.places[0];

    expect(beach.saved).toBe(false);
    expect(beach.photoCount).toBe(6);
    expect(beach.photoIds).toEqual([1, 2, 3, 4]);
    expect(nice.photoCount).toBe(6);
  });

  it('lists transport under both its start and end place with the matching roles', () => {
    const input = empty();
    input.locations = [place(1, 'Gare de Lyon', 'Paris'), place(2, 'Gare Part-Dieu', 'Lyon')];
    input.transportation = [
      {
        id: 7, type: 'train', startLocationId: 1, endLocationId: 2, startLocationText: null, endLocationText: null,
        scheduledStart: '2026-06-01T08:00:00Z', scheduledEnd: '2026-06-01T10:00:00Z', startTimezone: null, endTimezone: null, status: 'scheduled',
      },
      {
        id: 8, type: 'taxi', startLocationId: 1, endLocationId: 1, startLocationText: null, endLocationText: null,
        scheduledStart: '2026-06-02T08:00:00Z', scheduledEnd: null, startTimezone: null, endTimezone: null, status: 'scheduled',
      },
    ];

    const { cities } = buildTripCities(input);
    const paris = cities.find((c) => c.city === 'Paris')!;
    const lyon = cities.find((c) => c.city === 'Lyon')!;

    expect(paris.places[0].transportation.map((t) => [t.id, t.roles])).toEqual([
      [7, ['start']],
      [8, ['start', 'end']],
    ]);
    expect(lyon.places[0].transportation.map((t) => [t.id, t.roles])).toEqual([[7, ['end']]]);
  });

  it('orders by a meal day, then its linked activity start, never by when it was logged', () => {
    const input = empty();
    input.locations = [place(1, 'A', 'Alpha'), place(2, 'B', 'Beta'), place(3, 'C', 'Gamma')];
    const meal = (id: number, locationId: number, extra: object) => ({
      id, locationId, restaurantName: 'R', dish: 'D', rating: 5, activityId: null,
      date: null, createdAt: '2020-01-01T00:00:00Z', ...extra,
    });
    input.foodLogEntries = [
      meal(1, 1, { date: '2026-06-03T00:00:00Z' }),
      meal(2, 2, { activityStartTime: '2026-06-02T12:00:00Z', activityId: 9 }),
      meal(3, 3, {}), // undated and unlinked: logged in 2020, which must not count
    ];

    const { cities } = buildTripCities(input);

    expect(cities.map((c) => c.city)).toEqual(['Beta', 'Alpha', 'Gamma']);
    expect(cities[1].places[0].foodLogEntries[0].date).toBe('2026-06-03');
    expect(cities[0].places[0].foodLogEntries[0].date).toBeNull();
    expect(cities[2].firstDate).toBeNull();
  });

  it('ignores items whose place is not in the list and an undated meal never affects the order', () => {
    const input = empty();
    input.locations = [place(1, 'A', 'Alpha'), place(2, 'B', 'Beta')];
    input.activities = [activity(1, 99, '2026-01-01T00:00:00Z'), activity(2, 2, '2026-06-01T00:00:00Z')];
    input.foodLogEntries = [
      { id: 1, locationId: 1, restaurantName: 'R', dish: 'D', rating: 5, activityId: null, createdAt: '2020-01-01T00:00:00Z' },
    ];

    const { cities } = buildTripCities(input);

    expect(cities.map((c) => c.city)).toEqual(['Beta', 'Alpha']);
    expect(cities[1].places[0].foodLogEntries).toHaveLength(1);
    expect(cities[1].places[0].firstDate).toBeNull();
  });

  it('does not leak the working firstMs field into the response', () => {
    const input = empty();
    input.locations = [place(1, 'A', 'Alpha')];
    input.activities = [activity(1, 1, '2026-06-01T00:00:00Z')];

    const [group] = buildTripCities(input).cities;

    expect(group).not.toHaveProperty('firstMs');
    expect(group.places[0]).not.toHaveProperty('firstMs');
  });
});

describe('tripCitiesService.getTripCities', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyTrip.mockResolvedValue({} as never);
    for (const model of Object.values(mockPrisma)) model.findMany.mockResolvedValue([]);
  });

  it('checks view access first and queries only items that have a place', async () => {
    await tripCitiesService.getTripCities(1, 5);

    expect(mockVerifyTrip).toHaveBeenCalledWith(1, 5, 'view');
    expect(mockPrisma.activity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: 5, locationId: { not: null } } })
    );
    expect(mockPrisma.photo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: 5, locationId: { not: null } } })
    );
  });

  it('returns nothing and reads nothing when access is denied', async () => {
    mockVerifyTrip.mockRejectedValue(new AppError('no', 403) as never);

    await expect(tripCitiesService.getTripCities(1, 5)).rejects.toMatchObject({ statusCode: 403 });
    expect(mockPrisma.location.findMany).not.toHaveBeenCalled();
  });
});
