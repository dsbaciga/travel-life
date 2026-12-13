class MockDecimal {
  private value: string;
  constructor(value: string | number) {
    this.value = String(value);
  }
  toString(): string {
    return this.value;
  }
  toNumber(): number {
    return Number(this.value);
  }
  valueOf(): number {
    return Number(this.value);
  }
}

jest.mock('@prisma/client', () => {
  const actual = jest.requireActual('@prisma/client');
  return {
    ...actual,
    Prisma: {
      ...actual.Prisma,
      Decimal: MockDecimal,
    },
  };
});

const mockPrisma = {
  travelCompanion: {
    findFirst: jest.fn(),
  },
  trip: {
    findMany: jest.fn(),
  },
  location: {
    findMany: jest.fn(),
    groupBy: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
  },
  foodLogEntry: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
  photo: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
};

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: mockPrisma,
}));

jest.mock('sharp', () =>
  jest.fn(() => ({
    resize: jest.fn().mockReturnThis(),
    jpeg: jest.fn().mockReturnThis(),
    toFile: jest.fn().mockResolvedValue({}),
  }))
);

jest.mock('fs/promises', () => ({
  mkdir: jest.fn().mockResolvedValue(undefined),
  unlink: jest.fn().mockResolvedValue(undefined),
}));

import { companionService } from '../companion.service';

describe('companionService.getCompanionDossier', () => {
  const NOW = new Date('2026-12-13T12:00:00Z');

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: NOW });
    mockPrisma.user.findUnique.mockResolvedValue({ timezone: 'UTC' });
    mockPrisma.location.groupBy.mockResolvedValue([]);
    mockPrisma.location.findMany.mockResolvedValue([]);
    mockPrisma.foodLogEntry.findMany.mockResolvedValue([]);
    mockPrisma.foodLogEntry.count.mockResolvedValue(0);
    mockPrisma.photo.findMany.mockResolvedValue([]);
    mockPrisma.photo.count.mockResolvedValue(0);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const makeTrip = (id: number, status: string, start: string | null, end: string | null, countryCode: string | null = null) => ({
    id,
    title: `Trip ${id}`,
    status,
    startDate: start ? new Date(`${start}T00:00:00Z`) : null,
    endDate: end ? new Date(`${end}T00:00:00Z`) : null,
    tripType: null,
    tripTypeEmoji: null,
    countryCode,
    coverImagePath: null,
    coverImageThumbnailPath: null,
    coverPhoto: null,
  });

  const group = (city: string | null, countryCode: string | null, n: number) => ({
    city,
    countryCode,
    _count: { _all: n },
  });

  const baseCompanion = {
    id: 7,
    userId: 1,
    name: 'Elena',
    email: 'elena@example.com',
    phone: null,
    notes: 'Loves ramen',
    relationship: 'Friend',
    isMyself: false,
    avatarUrl: null,
    dietaryPreferences: ['vegetarian'],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('throws 404 when companion does not exist or belongs to another user', async () => {
    mockPrisma.travelCompanion.findFirst.mockResolvedValue(null);

    await expect(companionService.getCompanionDossier(1, 999)).rejects.toThrow(
      "We couldn't find that companion."
    );
    expect(mockPrisma.travelCompanion.findFirst).toHaveBeenCalledWith({
      where: { id: 999, userId: 1 },
    });
    expect(mockPrisma.trip.findMany).not.toHaveBeenCalled();
  });

  it('returns zeroed stats and empty lists when companion has no shared trips without querying child tables', async () => {
    mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
    mockPrisma.trip.findMany.mockResolvedValue([]);

    const dossier = await companionService.getCompanionDossier(1, 7);

    expect(dossier.companion).toEqual(baseCompanion);
    expect(dossier.stats).toEqual({
      tripCount: 0,
      completedTripCount: 0,
      totalDays: 0,
      countryCount: 0,
      cityCount: 0,
      placeCount: 0,
      photoCount: 0,
      mealCount: 0,
    });
    expect(dossier.trips).toEqual([]);
    expect(dossier.places).toEqual([]);
    expect(dossier.topPlaces).toEqual([]);
    expect(dossier.topMeals).toEqual([]);
    expect(dossier.recentPhotos).toEqual([]);
    expect(mockPrisma.location.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.foodLogEntry.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.photo.findMany).not.toHaveBeenCalled();
  });

  it('aggregates stats, filters unmapped/excluded places, resolves covers, and attaches tripTitle', async () => {
    mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
    mockPrisma.trip.findMany.mockResolvedValue([
      {
        id: 10,
        title: 'Autumn in Japan',
        status: 'Completed',
        startDate: new Date('2026-10-10T00:00:00Z'),
        endDate: new Date('2026-10-12T00:00:00Z'), // 3 inclusive days
        tripType: 'Culture',
        tripTypeEmoji: '⛩️',
        countryCode: 'jp',
        coverImagePath: '/uploads/covers/japan.jpg',
        coverImageThumbnailPath: null,
        coverPhoto: null,
      },
      {
        id: 11,
        title: 'Weekend in Seoul',
        status: 'Planning',
        startDate: new Date('2026-11-01T00:00:00Z'),
        endDate: new Date('2026-11-02T00:00:00Z'), // 2 inclusive days
        tripType: 'Food',
        tripTypeEmoji: '🍜',
        countryCode: null,
        coverImagePath: null,
        coverImageThumbnailPath: null,
        coverPhoto: {
          source: 'immich',
          immichAssetId: 'abc',
          localPath: null,
          thumbnailPath: '/api/immich/assets/abc/thumbnail',
        },
      },
    ]);

    // Map places: coordinates present, not excluded. Top places: rating 4+.
    mockPrisma.location.findMany
      .mockResolvedValueOnce([
        {
          id: 101,
          tripId: 10,
          name: 'Fushimi Inari',
          city: 'Kyoto',
          countryCode: 'JP',
          latitude: new MockDecimal('34.9671'),
          longitude: new MockDecimal('135.7727'),
          rating: 5,
        },
      ])
      .mockResolvedValueOnce([
        { id: 101, tripId: 10, name: 'Fushimi Inari', city: 'Kyoto', countryCode: 'JP', rating: 5 },
        { id: 103, tripId: 11, name: 'Gyeongbokgung', city: 'Seoul', countryCode: 'kr', rating: 5 },
      ]);
    // Visited places on the Completed trip only: two in Kyoto (case + whitespace differ).
    mockPrisma.location.groupBy.mockResolvedValue([group('Kyoto', 'JP', 1), group('kyoto ', 'JP', 1)]);

    mockPrisma.foodLogEntry.findMany.mockResolvedValue([
      {
        id: 201,
        tripId: 10,
        restaurantName: 'Honke Owariya',
        dish: 'Hōrai Soba',
        rating: 5,
        orderAgain: true,
        date: new Date('2026-10-11T00:00:00Z'),
      },
    ]);
    mockPrisma.foodLogEntry.count.mockResolvedValue(4);

    mockPrisma.photo.findMany.mockResolvedValue([
      {
        id: 301,
        tripId: 11,
        source: 'immich',
        mediaType: 'image',
        immichAssetId: 'img-1',
        localPath: null,
        thumbnailPath: '/api/immich/assets/img-1/thumbnail',
        caption: 'Palace roof',
        takenAt: new Date('2026-11-01T09:00:00Z'),
        isFavorite: true,
      },
    ]);
    mockPrisma.photo.count.mockResolvedValue(18);

    const dossier = await companionService.getCompanionDossier(1, 7);

    expect(mockPrisma.trip.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          archived: false,
          companionAssignments: { some: { companionId: 7 } },
          OR: [{ userId: 1 }, { collaborators: { some: { userId: 1 } } }],
        },
      })
    );

    expect(dossier.stats).toEqual({
      tripCount: 2,
      completedTripCount: 1,
      totalDays: 3, // the Planning trip's 2 days do not count
      countryCount: 1, // JP only; the Planning trip is KR
      cityCount: 1, // kyoto
      placeCount: 2,
      photoCount: 18,
      mealCount: 4,
    });

    expect(dossier.trips[0]).toMatchObject({
      id: 10,
      coverPhotoUrl: '/uploads/covers/japan.jpg',
      coverPhotoSource: 'local',
    });
    expect(dossier.trips[1]).toMatchObject({
      id: 11,
      coverPhotoUrl: '/api/immich/assets/abc/thumbnail',
      coverPhotoSource: 'immich',
    });

    expect(dossier.places).toHaveLength(1);
    expect(dossier.places[0]).toEqual({
      id: 101,
      name: 'Fushimi Inari',
      city: 'Kyoto',
      countryCode: 'JP',
      latitude: 34.9671,
      longitude: 135.7727,
      rating: 5,
      tripId: 10,
      tripTitle: 'Autumn in Japan',
    });

    expect(dossier.topPlaces).toEqual([
      {
        id: 101,
        name: 'Fushimi Inari',
        city: 'Kyoto',
        countryCode: 'JP',
        rating: 5,
        tripId: 10,
        tripTitle: 'Autumn in Japan',
      },
      {
        id: 103,
        name: 'Gyeongbokgung',
        city: 'Seoul',
        countryCode: 'kr',
        rating: 5,
        tripId: 11,
        tripTitle: 'Weekend in Seoul',
      },
    ]);

    expect(dossier.topMeals[0]).toMatchObject({
      id: 201,
      restaurantName: 'Honke Owariya',
      dish: 'Hōrai Soba',
      tripTitle: 'Autumn in Japan',
    });

    expect(dossier.recentPhotos[0]).toMatchObject({
      id: 301,
      tripId: 11,
      tripTitle: 'Weekend in Seoul',
      immichAssetId: 'img-1',
    });
  });

  it('falls back to immichAssetId for coverPhotoUrl when paths are null and includes excludeFromMap 4+ star places in topPlaces', async () => {
    mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
    mockPrisma.trip.findMany.mockResolvedValue([
      {
        id: 20,
        title: 'Immich Cover Trip',
        status: 'Completed',
        startDate: null,
        endDate: null,
        tripType: null,
        tripTypeEmoji: null,
        countryCode: 'FR',
        coverImagePath: null,
        coverImageThumbnailPath: null,
        coverPhoto: {
          source: 'immich',
          immichAssetId: 'asset-xyz',
          localPath: null,
          thumbnailPath: null,
        },
      },
    ]);
    mockPrisma.location.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 502, tripId: 20, name: 'Louvre Museum', city: 'Paris', countryCode: 'FR', rating: 5 },
        { id: 501, tripId: 20, name: 'Home Espresso Bar', city: 'Paris', countryCode: 'FR', rating: 4 },
      ]);
    mockPrisma.foodLogEntry.findMany.mockResolvedValue([]);
    mockPrisma.foodLogEntry.count.mockResolvedValue(0);
    mockPrisma.photo.findMany.mockResolvedValue([]);
    mockPrisma.photo.count.mockResolvedValue(0);

    const dossier = await companionService.getCompanionDossier(1, 7);

    expect(mockPrisma.trip.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          coverPhoto: {
            select: {
              source: true,
              immichAssetId: true,
              localPath: true,
              thumbnailPath: true,
            },
          },
        }),
      })
    );

    expect(dossier.trips[0]).toMatchObject({
      id: 20,
      coverPhotoUrl: '/api/immich/assets/asset-xyz/thumbnail',
      coverPhotoSource: 'immich',
    });
    expect(dossier.places).toEqual([]);
    expect(dossier.topPlaces).toEqual([
      {
        id: 502,
        name: 'Louvre Museum',
        city: 'Paris',
        countryCode: 'FR',
        rating: 5,
        tripId: 20,
        tripTitle: 'Immich Cover Trip',
      },
      {
        id: 501,
        name: 'Home Espresso Bar',
        city: 'Paris',
        countryCode: 'FR',
        rating: 4,
        tripId: 20,
        tripTitle: 'Immich Cover Trip',
      },
    ]);
  });

  describe('stats', () => {
    const statsFor = async (trips: ReturnType<typeof makeTrip>[]) => {
      mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
      mockPrisma.trip.findMany.mockResolvedValue(trips);
      return (await companionService.getCompanionDossier(1, 7)).stats;
    };

    it('lists every shared trip but counts days only for Completed and In Progress trips', async () => {
      mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
      mockPrisma.trip.findMany.mockResolvedValue([
        makeTrip(1, 'Completed', '2026-01-01', '2026-01-03', 'JP'),
        makeTrip(2, 'Cancelled', '2026-02-01', '2026-02-10', 'KR'),
        makeTrip(3, 'Dream', '2026-03-01', '2026-03-10', 'IT'),
        makeTrip(4, 'Planning', '2027-01-01', '2027-01-10', 'FR'),
        makeTrip(5, 'Planned', '2027-02-01', '2027-02-10', 'ES'),
      ]);

      const dossier = await companionService.getCompanionDossier(1, 7);

      expect(dossier.trips).toHaveLength(5);
      expect(dossier.stats).toMatchObject({
        tripCount: 5,
        completedTripCount: 1,
        totalDays: 3,
        countryCount: 1,
      });
      expect(mockPrisma.location.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tripId: { in: [1] }, excludeFromMap: false },
        })
      );
    });

    it('counts an In Progress trip only up to today on the user calendar', async () => {
      // 2026-12-13 12:00 UTC is already 2026-12-14 in Auckland.
      mockPrisma.user.findUnique.mockResolvedValue({ timezone: 'Pacific/Auckland' });
      const stats = await statsFor([makeTrip(1, 'In Progress', '2026-12-10', '2026-12-20')]);
      expect(stats.totalDays).toBe(5); // 10th to 14th
    });

    it('counts a whole In Progress trip that already ended in dates', async () => {
      const stats = await statsFor([makeTrip(1, 'In Progress', '2026-12-01', '2026-12-05')]);
      expect(stats.totalDays).toBe(5);
    });

    it('ignores an In Progress trip whose start is still ahead', async () => {
      const stats = await statsFor([makeTrip(1, 'In Progress', '2026-12-20', '2026-12-25')]);
      expect(stats.totalDays).toBe(0);
    });

    it('counts overlapping and touching trips as distinct calendar days', async () => {
      const stats = await statsFor([
        makeTrip(1, 'Completed', '2026-05-01', '2026-05-10'),
        makeTrip(2, 'Completed', '2026-05-05', '2026-05-12'), // overlaps: adds 11, 12
        makeTrip(3, 'Completed', '2026-05-06', '2026-05-07'), // inside another trip
        makeTrip(4, 'Completed', '2026-06-01', '2026-06-01'), // one day
      ]);
      expect(stats.totalDays).toBe(13);
    });

    it('adds no days for undated trips but still counts their country', async () => {
      const stats = await statsFor([
        makeTrip(1, 'Completed', null, null, 'FR'),
        makeTrip(2, 'Completed', '2026-05-01', null, 'FR'),
      ]);
      expect(stats).toMatchObject({ tripCount: 2, totalDays: 0, countryCount: 1 });
    });

    it('reports zero stats but still lists trips when every shared trip is still ahead', async () => {
      mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
      mockPrisma.trip.findMany.mockResolvedValue([
        makeTrip(1, 'Planning', '2027-01-01', '2027-01-05', 'JP'),
        makeTrip(2, 'Planned', '2027-03-01', '2027-03-05', 'KR'),
        makeTrip(3, 'Dream', null, null, 'IT'),
      ]);

      const dossier = await companionService.getCompanionDossier(1, 7);

      expect(dossier.trips).toHaveLength(3);
      expect(dossier.stats).toMatchObject({
        tripCount: 3,
        completedTripCount: 0,
        totalDays: 0,
        countryCount: 0,
        cityCount: 0,
        placeCount: 0,
      });
      expect(mockPrisma.location.groupBy).not.toHaveBeenCalled();
    });

    it('takes country, city and place counts from the visited-place groups', async () => {
      mockPrisma.location.groupBy.mockResolvedValue([
        group('Kyoto', 'JP', 3),
        group('Osaka', 'jp', 2),
        group(null, 'KR', 1),
        group(null, null, 4),
      ]);
      const stats = await statsFor([makeTrip(1, 'Completed', '2026-05-01', '2026-05-02', 'JP')]);
      expect(stats).toMatchObject({ placeCount: 10, cityCount: 2, countryCount: 2 });
    });
  });

  it('puts undated trips, photos and unrated items last in the query ordering', async () => {
    mockPrisma.travelCompanion.findFirst.mockResolvedValue(baseCompanion);
    mockPrisma.trip.findMany.mockResolvedValue([makeTrip(1, 'Completed', '2026-05-01', '2026-05-02')]);

    await companionService.getCompanionDossier(1, 7);

    const nullsLast = { sort: 'desc', nulls: 'last' };
    expect(mockPrisma.trip.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ startDate: nullsLast }, { createdAt: 'desc' }] })
    );
    expect(mockPrisma.photo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ isFavorite: 'desc' }, { takenAt: nullsLast }, { createdAt: 'desc' }],
      })
    );
    expect(mockPrisma.foodLogEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ orderAgain: 'desc' }, { rating: 'desc' }, { createdAt: 'desc' }], // rating is not nullable
      })
    );
    for (const call of mockPrisma.location.findMany.mock.calls) {
      expect(call[0].orderBy[0]).toEqual({ rating: nullsLast });
    }
  });
});
