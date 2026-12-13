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
  beforeEach(() => {
    jest.clearAllMocks();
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

    mockPrisma.location.findMany.mockResolvedValue([
      {
        id: 101,
        tripId: 10,
        name: 'Fushimi Inari',
        city: 'Kyoto',
        countryCode: 'JP',
        latitude: new MockDecimal('34.9671'),
        longitude: new MockDecimal('135.7727'),
        rating: 5,
        excludeFromMap: false,
      },
      {
        id: 102,
        tripId: 10,
        name: 'Kyoto Station Locker',
        city: 'kyoto ', // duplicate city (case + whitespace)
        countryCode: 'JP',
        latitude: new MockDecimal('34.9858'),
        longitude: new MockDecimal('135.7588'),
        rating: 3,
        excludeFromMap: true, // excluded from map places, counted in placeCount/cities
      },
      {
        id: 103,
        tripId: 11,
        name: 'Gyeongbokgung',
        city: 'Seoul',
        countryCode: 'kr',
        latitude: null,
        longitude: null, // missing coords -> excluded from map places, still included in topPlaces
        rating: 5,
        excludeFromMap: false,
      },
    ]);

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
      totalDays: 5,
      countryCount: 2, // JP + KR
      cityCount: 2, // kyoto + seoul
      placeCount: 3,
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
    mockPrisma.location.findMany.mockResolvedValue([
      {
        id: 501,
        tripId: 20,
        name: 'Home Espresso Bar',
        city: 'Paris',
        countryCode: 'FR',
        latitude: new MockDecimal('48.8566'),
        longitude: new MockDecimal('2.3522'),
        rating: 4,
        excludeFromMap: true,
      },
      {
        id: 502,
        tripId: 20,
        name: 'Louvre Museum',
        city: 'Paris',
        countryCode: 'FR',
        latitude: null,
        longitude: null,
        rating: 5,
        excludeFromMap: false,
      },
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
});
