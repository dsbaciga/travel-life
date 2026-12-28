/**
 * Backup Service Tests
 *
 * Test cases:
 * - BKP-001: createBackup generates correct JSON structure with version and exportDate
 * - BKP-002: createBackup includes user settings (timezone, API keys)
 * - BKP-003: createBackup includes tags and companions
 * - BKP-004: createBackup includes trips with all related entities
 * - BKP-005: createBackup includes location categories
 * - BKP-006: createBackup includes global checklists
 * - BKP-007: createBackup includes travel documents with masked document numbers
 * - BKP-008: createBackup includes trip series
 * - BKP-009: createBackup throws 404 when user not found
 * - BKP-010: createBackup throws 500 on database error
 * - BKP-011: createBackup handles trips with no related data
 * - BKP-012: createBackup batches trip loading for large datasets
 */

import { withTripBookingCosts } from '../../__tests__/helpers/bookingCostRows';
import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// Mock @prisma/client BEFORE any imports that depend on it
jest.mock('@prisma/client', () => {
  class MockDecimal {
    private value: string;
    constructor(value: string | number) {
      this.value = String(value);
    }
    toString(): string { return this.value; }
    toNumber(): number { return parseFloat(this.value); }
    valueOf(): number { return this.toNumber(); }
  }
  return {
    Prisma: { Decimal: MockDecimal },
  };
});

// Mock the database config
const mockPrisma = {
  user: {
    findUnique: jest.fn(),
  },
  userPreferences: {
    findUnique: jest.fn(),
  },
  userIntegrations: {
    findUnique: jest.fn(),
  },
  trip: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
  tripTag: {
    findMany: jest.fn(),
  },
  travelCompanion: {
    findMany: jest.fn(),
  },
  locationCategory: {
    findMany: jest.fn(),
  },
  customItemType: {
    findMany: jest.fn(),
  },
  checklist: {
    findMany: jest.fn(),
  },
  travelDocument: {
    findMany: jest.fn(),
  },
  loyaltyProgram: {
    findMany: jest.fn(),
  },
  tripSeries: {
    findMany: jest.fn(),
  },
  savedLink: {
    findMany: jest.fn(),
  },
  photo: {
    findMany: jest.fn(),
  },
};

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: mockPrisma,
}));

// Mock the maskDocumentNumber function
jest.mock('../../types/travelDocument.types', () => ({
  maskDocumentNumber: jest.fn((num: string | null) => {
    if (!num) return null;
    return '****' + num.slice(-4);
  }),
}));

// Import the service after all mocks
import { createBackup } from '../backup.service';
import { BACKUP_VERSION, BackupDataSchema } from '../../types/backup.types';

describe('BackupService', () => {
  const mockUser = {
    username: 'testuser',
    email: 'test@example.com',
    timezone: 'America/New_York',
    activityCategories: [{ name: 'Sightseeing', emoji: 'museum' }],
    tripTypes: [{ name: 'Vacation', emoji: 'palm_tree' }],
    dietaryPreferences: ['gluten-free'],
    useCustomMapStyle: false,
    showBudget: false,
    baseCurrency: 'USD',
    preferredMapsApp: 'google',
    immichApiUrl: 'http://localhost:2283',
    immichApiKey: 'immich-key',
    weatherApiKey: 'weather-key',
    aviationstackApiKey: 'aviation-key',
    openrouteserviceApiKey: 'ors-key',
    llmApiKey: null,
    llmBaseUrl: null,
    llmModel: null,
    smtpPassword: 'smtp-secret',
  };

  const mockTags = [
    { name: 'Beach', color: '#0000ff', textColor: '#ffffff' },
    { name: 'City', color: '#ff0000', textColor: '#ffffff' },
  ];

  const mockCompanions = [
    {
      name: 'John',
      email: 'john@example.com',
      phone: null,
      notes: null,
      relationship: 'friend',
      isMyself: false,
      avatarUrl: null,
      dietaryPreferences: ['vegetarian'],
      medicalNotes: 'Carries EpiPen',
      allergies: ['peanuts'],
    },
  ];

  const mockLocationCategories = [
    { name: 'Restaurant', icon: 'utensils', color: '#ff9900', isDefault: false },
  ];

  const mockChecklists = [
    {
      name: 'Packing List',
      description: 'Things to pack',
      type: 'packing',
      isDefault: true,
      sortOrder: 0,
      items: [
        { name: 'Passport', description: null, isChecked: false, isDefault: true, sortOrder: 0, metadata: null, checkedAt: null },
      ],
    },
  ];

  const mockTravelDocuments = [
    {
      type: 'PASSPORT',
      issuingCountry: 'US',
      documentNumber: 'AB1234567',
      issueDate: new Date('2020-01-01'),
      expiryDate: new Date('2030-01-01'),
      name: 'Main Passport',
      notes: null,
      isPrimary: true,
      alertDaysBefore: 180,
    },
  ];

  const mockTripSeries = [
    { id: 1, name: 'Europe Series', description: 'Annual trips to Europe' },
  ];

  const mockUnfiledSavedLinks = [
    {
      url: 'https://example.com/inbox-guide',
      title: 'Inbox Guide',
      description: null,
      siteName: 'Example',
      imageUrl: null,
      notes: 'Read later',
      source: 'MANUAL',
      metadataStatus: 'FETCHED',
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();

    // Setup default mock returns
    // Identity from users; display preferences and integration settings from their own tables
    // (mockUser carries the columns of all three, each lookup reads the ones it owns).
    mockPrisma.user.findUnique.mockResolvedValue(mockUser);
    mockPrisma.userPreferences.findUnique.mockResolvedValue({ userId: 1, ...mockUser });
    mockPrisma.userIntegrations.findUnique.mockResolvedValue({ userId: 1, ...mockUser });
    mockPrisma.tripTag.findMany.mockResolvedValue(mockTags);
    mockPrisma.travelCompanion.findMany.mockResolvedValue(mockCompanions);
    mockPrisma.locationCategory.findMany.mockResolvedValue(mockLocationCategories);
    mockPrisma.customItemType.findMany.mockResolvedValue([]);
    mockPrisma.checklist.findMany.mockResolvedValue(mockChecklists);
    mockPrisma.travelDocument.findMany.mockResolvedValue(mockTravelDocuments);
    mockPrisma.loyaltyProgram.findMany.mockResolvedValue([]);
    mockPrisma.tripSeries.findMany.mockResolvedValue(mockTripSeries);
    mockPrisma.savedLink.findMany.mockResolvedValue(mockUnfiledSavedLinks);
    mockPrisma.trip.findMany.mockResolvedValue([]); // No trips by default
    mockPrisma.photo.findMany.mockResolvedValue([]); // No photos by default
  });

  describe('createBackup', () => {
    it('BKP-001: generates correct JSON structure with version and exportDate', async () => {
      const result = await createBackup(1);

      // Asserted against the constant so a version bump does not fail this test;
      // the shape assertions below are what actually guard the format.
      expect(result.version).toBe(BACKUP_VERSION);
      expect(result.exportDate).toBeDefined();
      expect(new Date(result.exportDate).getTime()).not.toBeNaN();
    });

    it('BKP-002: includes non-secret user settings and masks all secret fields to null', async () => {
      const result = await createBackup(1);

      // Non-secret config travels with the backup
      expect(result.user.username).toBe('testuser');
      expect(result.user.email).toBe('test@example.com');
      expect(result.user.timezone).toBe('America/New_York');
      expect(result.user.immichApiUrl).toBe('http://localhost:2283');

      // SECURITY: secret fields must NEVER be exported as plaintext
      expect(result.user.immichApiKey).toBeNull();
      expect(result.user.weatherApiKey).toBeNull();
      expect(result.user.aviationstackApiKey).toBeNull();
      expect(result.user.openrouteserviceApiKey).toBeNull();
      expect(result.user.llmApiKey).toBeNull();
      expect(result.user.smtpPassword).toBeNull();
    });

    it('BKP-003: includes tags and companions', async () => {
      const result = await createBackup(1);

      expect(result.tags).toHaveLength(2);
      expect(result.tags[0].name).toBe('Beach');
      expect(result.tags[1].name).toBe('City');

      expect(result.companions).toHaveLength(1);
      expect(result.companions[0].name).toBe('John');
      expect(result.companions[0].dietaryPreferences).toEqual(['vegetarian']);
    });

    it('BKP-004: includes trips with all related entities', async () => {
      // Mock trip IDs batch
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);

      // Mock full trip data
      const fullTrip = {
        id: 1,
        title: 'Italy Trip',
        description: 'Visit Rome and Florence',
        startDate: '2024-07-01',
        endDate: '2024-07-15',
        timezone: 'Europe/Rome',
        status: 'Planning',
        privacyLevel: 'Private',
        coverPhotoId: null,
        bannerPhotoId: null,
        addToPlacesVisited: true,
        tripType: 'Vacation',
        tripTypeEmoji: 'palm_tree',
        seriesId: null,
        seriesOrder: null,
        locations: [
          { id: 1, name: 'Colosseum', latitude: 41.8902, longitude: 12.4922, category: { name: 'Sightseeing', icon: 'museum', color: '#ff0000', isDefault: true }, children: [] },
        ],
        photos: [],
        activities: [
          { id: 1, parentId: null, name: 'Visit Colosseum', description: null, category: 'Sightseeing', allDay: false, startTime: '2024-07-02T09:00:00Z', endTime: '2024-07-02T12:00:00Z', timezone: 'Europe/Rome', cost: 16, currency: 'EUR', bookingUrl: null, bookingReference: null, notes: null, manualOrder: null },
        ],
        transportation: [
          {
            type: 'flight',
            startLocationId: null,
            startLocationText: 'JFK',
            endLocationId: null,
            endLocationText: 'FCO',
            scheduledStart: '2024-07-01T08:00:00Z',
            scheduledEnd: '2024-07-01T20:00:00Z',
            startTimezone: 'America/New_York',
            endTimezone: 'Europe/Rome',
            actualStart: null,
            actualEnd: null,
            company: 'Alitalia',
            referenceNumber: 'AZ609',
            seatNumber: '14A',
            bookingReference: 'ABC123',
            bookingUrl: null,
            cost: 800,
            currency: 'USD',
            status: 'confirmed',
            delayMinutes: null,
            notes: null,
            connectionGroupId: null,
            isAutoGenerated: false,
            calculatedDistance: null,
            calculatedDuration: null,
            distanceSource: null,
            flightTracking: { flightNumber: 'AZ609', airlineCode: 'AZ', status: 'scheduled', gate: 'B22', terminal: '1', baggageClaim: null },
          },
        ],
        lodging: [
          { id: 1, type: 'hotel', name: 'Hotel Roma', address: 'Via Roma 1', checkInDate: '2024-07-01', checkOutDate: '2024-07-15', timezone: 'Europe/Rome', confirmationNumber: 'HTL123', bookingUrl: null, cost: 2000, currency: 'EUR', notes: null },
        ],
        journalEntries: [
          { date: '2024-07-01', title: 'Arrival Day', content: 'Arrived in Rome!', entryType: 'daily', mood: 'happy', weatherNotes: null },
        ],
        photoAlbums: [
          { name: 'Rome Photos', description: null, coverPhotoId: null, photoAssignments: [] },
        ],
        weatherData: [
          { locationId: 1, date: '2024-07-01', temperatureHigh: 90, temperatureLow: 72, conditions: 'sunny', precipitation: null, humidity: 55, windSpeed: 8 },
        ],
        tagAssignments: [{ tag: { name: 'City' } }],
        companionAssignments: [{ companion: { name: 'John' } }],
        checklists: [
          { name: 'Trip Packing', description: null, type: 'packing', isDefault: false, sortOrder: 0, items: [] },
        ],
        entityLinks: [
          { sourceType: 'ACTIVITY', sourceId: 1, targetType: 'LOCATION', targetId: 1, relationship: 'OCCURRED_AT', sortOrder: null, notes: null },
        ],
        languages: [
          { languageCode: 'it', language: 'Italian' },
        ],
      };

      mockPrisma.trip.findUnique.mockResolvedValue(fullTrip);

      const result = await createBackup(1);

      expect(result.trips).toHaveLength(1);
      const trip = result.trips[0];
      expect(trip.title).toBe('Italy Trip');
      expect(trip.locations).toHaveLength(1);
      expect(trip.activities).toHaveLength(1);
      expect(trip.transportation).toHaveLength(1);
      expect(trip.transportation![0].flightTracking).toBeDefined();
      expect(trip.lodging).toHaveLength(1);
      expect(trip.journalEntries).toHaveLength(1);
      expect(trip.tags).toEqual(['City']);
      expect(trip.companions).toEqual(['John']);
      expect(trip.entityLinks).toHaveLength(1);
      expect(trip.tripLanguages).toHaveLength(1);
    });

    it('BKP-013: includes food log entries on trips', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        title: 'Food Trip',
        locations: [],
        photos: [],
        activities: [],
        transportation: [],
        lodging: [],
        journalEntries: [],
        photoAlbums: [],
        weatherData: [],
        tagAssignments: [],
        companionAssignments: [],
        checklists: [],
        languages: [],
        foodLogEntries: [
          {
            restaurantName: 'Trattoria', dish: 'Carbonara', rating: 5, notes: null, orderAgain: true, date: new Date('2026-11-29T00:00:00.000Z'), activityId: 4, locationId: null,
            photos: [{ photoId: 12, sortOrder: 1 }],
          },
          { restaurantName: 'Cafe', dish: 'Flat white', rating: 4, notes: null, orderAgain: false, date: null, activityId: null, locationId: null },
        ],
      });

      const result = await createBackup(1);

      // Attached photos are exported by their (old) photo id so restore can remap them;
      // an entry with no photos exports an empty list rather than omitting the key.
      expect(result.trips[0].foodLogEntries).toEqual([
        {
          restaurantName: 'Trattoria', dish: 'Carbonara', rating: 5, notes: null, orderAgain: true, date: new Date('2026-11-29T00:00:00.000Z'), activityId: 4, locationId: null,
          photos: [{ photoId: 12, sortOrder: 1 }],
        },
        // An undated meal exports an explicit null day
        { restaurantName: 'Cafe', dish: 'Flat white', rating: 4, notes: null, orderAgain: false, date: null, activityId: null, locationId: null, photos: [] },
      ]);
    });

    it('BKP-014: exports standalone deadlines with a null target and their title', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        title: 'Deadline Trip',
        locations: [],
        photos: [],
        activities: [],
        transportation: [],
        lodging: [],
        journalEntries: [],
        photoAlbums: [],
        weatherData: [],
        tagAssignments: [],
        companionAssignments: [],
        checklists: [],
        languages: [],
        bookingDeadlines: [
          {
            lodgingId: null, transportationId: null, activityId: null, title: 'Renew passport',
            kind: 'other', dueAt: new Date('2026-12-01T12:00:00Z'), note: null, dismissedAt: null,
          },
          {
            lodgingId: 7, transportationId: null, activityId: null, title: null,
            kind: 'cancellation', dueAt: new Date('2026-12-02T12:00:00Z'), note: 'Free until noon', dismissedAt: null,
          },
        ],
      });

      const result = await createBackup(1);

      expect(result.trips[0].bookingDeadlines).toEqual([
        {
          entityType: null, entityId: null, title: 'Renew passport', kind: 'other',
          dueAt: '2026-12-01T12:00:00.000Z', note: null, dismissedAt: null,
        },
        {
          entityType: 'lodging', entityId: 7, title: null, kind: 'cancellation',
          dueAt: '2026-12-02T12:00:00.000Z', note: 'Free until noon', dismissedAt: null,
        },
      ]);
    });

    it('BKP-015b: exports the Google Photos id of imported photos', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1, title: 'Photos Trip', locations: [], photos: [], activities: [], transportation: [],
        lodging: [], journalEntries: [], photoAlbums: [], weatherData: [], tagAssignments: [],
        companionAssignments: [], checklists: [], languages: [], stops: [],
      });
      mockPrisma.photo.findMany.mockResolvedValueOnce([
        { id: 7, source: 'local', immichAssetId: null, googlePhotosId: 'gp-abc', localPath: '/uploads/photos/a.jpg' },
      ]);

      const result = await createBackup(1);

      expect(mockPrisma.photo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ select: expect.objectContaining({ googlePhotosId: true }) })
      );
      expect(result.trips[0].photos[0]).toMatchObject({ source: 'local', googlePhotosId: 'gp-abc' });
    });

    it('BKP-015: exports route stops in order without ids or positions', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        title: 'Stops Trip',
        locations: [],
        photos: [],
        activities: [],
        transportation: [],
        lodging: [],
        journalEntries: [],
        photoAlbums: [],
        weatherData: [],
        tagAssignments: [],
        companionAssignments: [],
        checklists: [],
        languages: [],
        stops: [
          { name: 'Rome', latitude: 41.9, longitude: 12.5, nights: 3, locationId: 4 },
          { name: 'Florence', latitude: 43.77, longitude: 11.25, nights: null, locationId: null },
        ],
      });

      const result = await createBackup(1);

      expect(result.trips[0].stops).toEqual([
        { name: 'Rome', latitude: 41.9, longitude: 12.5, nights: 3, locationId: 4 },
        { name: 'Florence', latitude: 43.77, longitude: 11.25, nights: null, locationId: null },
      ]);
      expect(mockPrisma.trip.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({ stops: expect.objectContaining({ orderBy: { position: 'asc' } }) }),
        })
      );
    });

    it('BKP-016: exports the receipt path and metadata of expenses (paths only, no image bytes)', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        title: 'Receipt Trip',
        locations: [], photos: [], activities: [], transportation: [], lodging: [],
        journalEntries: [], photoAlbums: [], weatherData: [], tagAssignments: [],
        companionAssignments: [], checklists: [], languages: [], bookingDeadlines: [],
        expenses: [
          {
            id: 1, description: 'Ramen', category: 'food', amount: 12, currency: 'JPY',
            exchangeRate: null, baseAmount: null, baseCurrency: null, date: null, notes: null,
            receiptPath: '/uploads/receipts/a.jpg', receiptMimeType: 'image/jpeg',
            receiptSizeBytes: 4321, receiptUploadedAt: new Date('2026-05-02T10:00:00Z'),
          },
        ],
      });

      const result = await createBackup(1);

      // The query asks the database for the receipt columns...
      const query = mockPrisma.trip.findUnique.mock.calls[0][0] as {
        include: { expenses: { select: Record<string, boolean> } };
      };
      expect(query.include.expenses.select).toMatchObject({
        receiptPath: true, receiptMimeType: true, receiptSizeBytes: true, receiptUploadedAt: true,
      });
      // ...and they reach the backup, where the schema accepts them.
      expect(result.trips[0].expenses![0].receiptPath).toBe('/uploads/receipts/a.jpg');
      expect(result.trips[0].expenses![0].receiptSizeBytes).toBe(4321);
      expect(JSON.stringify(result)).not.toMatch(/base64/i);
    });

    it('BKP-SET-001: exports settlement payments by person name, the owner without one', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        userId: 1,
        title: 'Split Trip',
        locations: [], photos: [], activities: [], transportation: [], lodging: [],
        journalEntries: [], photoAlbums: [], weatherData: [], tagAssignments: [],
        companionAssignments: [], checklists: [], languages: [], bookingDeadlines: [],
        settlements: [
          {
            amount: 25.5,
            currency: 'EUR',
            date: new Date('2026-05-03T00:00:00Z'),
            notes: 'Cash',
            fromCompanion: { name: 'Alice', isMyself: false, linkedUserId: null },
            toCompanion: { name: 'Me', isMyself: true, linkedUserId: 1 },
          },
        ],
      });

      const result = await createBackup(1);

      const query = mockPrisma.trip.findUnique.mock.calls[0][0] as {
        include: { settlements: { select: Record<string, unknown> } };
      };
      expect(query.include.settlements.select).toMatchObject({ amount: true, currency: true, date: true });
      expect(result.trips[0].settlements).toEqual([
        expect.objectContaining({
          fromIsOwner: false,
          fromCompanionName: 'Alice',
          toIsOwner: true,
          toCompanionName: null,
          amount: 25.5,
          currency: 'EUR',
          notes: 'Cash',
        }),
      ]);
      // The people are never exported by id.
      expect(JSON.stringify(result.trips[0].settlements)).not.toMatch(/CompanionId/);
    });

    it('BKP-005: includes location categories', async () => {
      const result = await createBackup(1);

      expect(result.locationCategories).toHaveLength(1);
      expect(result.locationCategories[0].name).toBe('Restaurant');
    });

    it('BKP-006: includes global checklists', async () => {
      const result = await createBackup(1);

      expect(result.checklists).toHaveLength(1);
      expect(result.checklists[0].name).toBe('Packing List');
      expect(result.checklists[0].items).toHaveLength(1);
    });

    it('BKP-007b: includes loyalty programs with the full membership number', async () => {
      mockPrisma.loyaltyProgram.findMany.mockResolvedValue([
        {
          id: 3,
          userId: 1,
          name: 'SkyMiles',
          type: 'AIRLINE',
          providerName: 'Delta Air Lines',
          providerCode: 'DL',
          alliance: 'SkyTeam',
          aliases: ['Delta'],
          membershipNumber: '9876543210',
          tier: 'Gold',
          pointsBalance: 12500,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const result = await createBackup(1);

      expect(mockPrisma.loyaltyProgram.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 1 } })
      );
      expect(result.loyaltyPrograms).toEqual([
        expect.objectContaining({ id: 3, membershipNumber: '9876543210', providerCode: 'DL' }),
      ]);
      // No user id or timestamps leak into the file
      expect(result.loyaltyPrograms![0]).not.toHaveProperty('userId');
    });

    it('BKP-007: includes travel documents with masked numbers', async () => {
      const result = await createBackup(1);

      expect(result.travelDocuments).toBeDefined();
      expect(result.travelDocuments).toHaveLength(1);
      expect(result.travelDocuments![0].type).toBe('PASSPORT');
      expect(result.travelDocuments![0].documentNumber).toBe('****4567');
    });

    it('BKP-008: includes trip series', async () => {
      const result = await createBackup(1);

      expect(result.tripSeries).toBeDefined();
      expect(result.tripSeries).toHaveLength(1);
      expect(result.tripSeries![0].name).toBe('Europe Series');
    });

    it('BKP-009: throws 404 when user not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(createBackup(999)).rejects.toThrow("We couldn't find that user.");
    });

    it('BKP-010: throws 500 on database error with specific message', async () => {
      mockPrisma.user.findUnique.mockRejectedValue(new Error('DB connection failed'));

      await expect(createBackup(1)).rejects.toThrow('Failed to create backup: DB connection failed');
    });

    it('BKP-011: handles empty data (no trips, tags, companions)', async () => {
      mockPrisma.tripTag.findMany.mockResolvedValue([]);
      mockPrisma.travelCompanion.findMany.mockResolvedValue([]);
      mockPrisma.locationCategory.findMany.mockResolvedValue([]);
      mockPrisma.checklist.findMany.mockResolvedValue([]);
      mockPrisma.travelDocument.findMany.mockResolvedValue([]);
      mockPrisma.loyaltyProgram.findMany.mockResolvedValue([]);
      mockPrisma.tripSeries.findMany.mockResolvedValue([]);
      mockPrisma.savedLink.findMany.mockResolvedValue([]);

      const result = await createBackup(1);

      expect(result.trips).toHaveLength(0);
      expect(result.tags).toHaveLength(0);
      expect(result.companions).toHaveLength(0);
      expect(result.locationCategories).toHaveLength(0);
      expect(result.checklists).toHaveLength(0);
    });

    it('BKP-012: exports v1.11.0 fields (incl. activity/lodging locationId) (expenses, emergencyInfo, unfiledSavedLinks, FX snapshots, user/companion/trip fields)', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue(withTripBookingCosts({
        id: 1,
        title: 'Japan Trip',
        description: null,
        startDate: '2026-04-01',
        endDate: '2026-04-14',
        timezone: 'Asia/Tokyo',
        status: 'Planned',
        privacyLevel: 'Private',
        archived: true,
        excludeFromAutoShare: true,
        coverPhotoId: null,
        bannerPhotoId: null,
        addToPlacesVisited: true,
        tripType: 'Leisure',
        tripTypeEmoji: null,
        seriesId: null,
        seriesOrder: null,
        budget: 5000,
        budgetCurrency: 'USD',
        defaultCurrency: 'EUR',
        countryCode: 'JP',
        locations: [],
        photos: [],
        activities: [
          {
            id: 1,
            parentId: null,
            locationId: 7,
            name: 'Ramen Dinner',
            description: null,
            category: 'Dining',
            allDay: false,
            startTime: null,
            endTime: null,
            timezone: 'Asia/Tokyo',
            cost: 1500,
            currency: 'JPY',
            exchangeRate: 0.0067,
            baseAmount: 10.05,
            baseCurrency: 'USD',
            bookingUrl: null,
            bookingReference: null,
            notes: null,
            manualOrder: null,
            dietaryTags: ['pork'],
          },
        ],
        transportation: [
          {
            type: 'train',
            startLocationId: null,
            startLocationText: 'Tokyo',
            endLocationId: null,
            endLocationText: 'Kyoto',
            scheduledStart: null,
            scheduledEnd: null,
            startTimezone: null,
            endTimezone: null,
            actualStart: null,
            actualEnd: null,
            company: 'JR',
            referenceNumber: null,
            seatNumber: null,
            bookingReference: null,
            bookingUrl: null,
            cost: 14000,
            currency: 'JPY',
            exchangeRate: 0.0067,
            baseAmount: 93.8,
            baseCurrency: 'USD',
            status: 'on_time',
            delayMinutes: null,
            notes: null,
            connectionGroupId: null,
            isAutoGenerated: false,
            calculatedDistance: null,
            calculatedDuration: null,
            distanceSource: null,
            flightTracking: null,
          },
        ],
        lodging: [
          {
            id: 1,
            locationId: 8,
            type: 'hotel',
            name: 'Ryokan',
            address: null,
            checkInDate: '2026-04-01',
            checkOutDate: '2026-04-05',
            timezone: 'Asia/Tokyo',
            confirmationNumber: null,
            bookingUrl: null,
            cost: 50000,
            currency: 'JPY',
            exchangeRate: 0.0067,
            baseAmount: 335,
            baseCurrency: 'USD',
            notes: null,
          },
        ],
        journalEntries: [],
        photoAlbums: [],
        weatherData: [],
        tagAssignments: [],
        companionAssignments: [],
        checklists: [],
        entityLinks: [],
        languages: [],
        savedLinks: [],
        customItems: [
          {
            id: 1,
            name: 'Pocket WiFi',
            notes: null,
            allDay: false,
            startTime: null,
            endTime: null,
            timezone: null,
            locationId: null,
            cost: 8000,
            currency: 'JPY',
            exchangeRate: 0.0067,
            baseAmount: 53.6,
            baseCurrency: 'USD',
            url: null,
            confirmationNumber: null,
            type: { name: 'Gear' },
          },
        ],
        expenses: [
          {
            id: 10,
            description: 'Suica top-up',
            category: 'transportation',
            amount: 3000,
            currency: 'JPY',
            exchangeRate: 0.0067,
            baseAmount: 20.1,
            baseCurrency: 'USD',
            date: '2026-04-02',
            notes: 'At station',
          },
        ],
        emergencyInfo: {
          insuranceProvider: 'WorldNomads',
          insurancePolicyNumber: 'WN-12345',
          insuranceAssistancePhone: '+1-800-555-0199',
          embassyName: 'U.S. Embassy Tokyo',
          embassyPhone: '+81-3-3224-5000',
          embassyAddress: '1-10-5 Akasaka, Minato-ku',
          notes: 'Keep copy in daypack',
        },
      }));

      const result = await createBackup(1);

      expect(result.version).toBe('1.12.0');
      expect(result.user.dietaryPreferences).toEqual(['gluten-free']);
      expect(result.user.useCustomMapStyle).toBe(false);
      expect(result.user.showBudget).toBe(false);
      expect(result.user.baseCurrency).toBe('USD');
      expect(result.user.preferredMapsApp).toBe('google');
      expect(result.companions[0].medicalNotes).toBe('Carries EpiPen');
      expect(result.companions[0].allergies).toEqual(['peanuts']);
      expect(result.unfiledSavedLinks).toHaveLength(1);
      expect(result.unfiledSavedLinks![0].url).toBe('https://example.com/inbox-guide');

      const trip = result.trips[0];
      expect(trip.archived).toBe(true);
      expect(trip.excludeFromAutoShare).toBe(true);
      expect(trip.budget).toBe(5000);
      expect(trip.budgetCurrency).toBe('USD');
      expect(trip.defaultCurrency).toBe('EUR');
      expect(trip.countryCode).toBe('JP');
      expect(trip.activities![0].locationId).toBe(7);
      expect(trip.lodging![0].locationId).toBe(8);
      expect(trip.activities![0].dietaryTags).toEqual(['pork']);
      expect(trip.activities![0].exchangeRate).toBe(0.0067);
      expect(trip.transportation![0].baseAmount).toBe(93.8);
      expect(trip.lodging![0].baseCurrency).toBe('USD');
      expect(trip.customItems![0].exchangeRate).toBe(0.0067);
      expect(trip.expenses).toHaveLength(1);
      expect(trip.expenses![0].description).toBe('Suica top-up');
      expect(trip.emergencyInfo?.insuranceProvider).toBe('WorldNomads');

      // Validate that BackupDataSchema accepts the full v1.8.0 output
      expect(() => BackupDataSchema.parse(result)).not.toThrow();
    });

    it('BKP-012b: exports expense payer and splits by companion name, not id', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        userId: 1,
        title: 'Split Trip',
        description: null,
        startDate: '2026-04-01',
        endDate: '2026-04-14',
        status: 'Planned',
        privacyLevel: 'Private',
        locations: [],
        photos: [],
        activities: [],
        transportation: [],
        lodging: [],
        journalEntries: [],
        photoAlbums: [],
        weatherData: [],
        tagAssignments: [],
        companionAssignments: [],
        checklists: [],
        languages: [],
        entityLinks: [],
        expenses: [
          {
            id: 10,
            description: 'Dinner',
            category: 'food',
            amount: 90,
            currency: 'EUR',
            date: null,
            notes: null,
            paidByOwner: false,
            splitMethod: 'equal',
            paidByCompanion: { name: 'Alice', isMyself: false, linkedUserId: null },
            splits: [
              // The trip owner is their "myself" companion in storage, exported as the owner.
              { amount: 45, percentage: null, companion: { name: 'Myself (me)', isMyself: true, linkedUserId: 1 } },
              { amount: 45, percentage: null, companion: { name: 'Alice', isMyself: false, linkedUserId: null } },
            ],
          },
        ],
      });

      const result = await createBackup(1);
      const expense = result.trips[0].expenses![0];

      expect(expense.paidByCompanionName).toBe('Alice');
      expect(expense.paidByOwner).toBe(false);
      expect(expense.splitMethod).toBe('equal');
      expect(expense.splits).toEqual([
        { isOwner: true, amount: 45, percentage: null, companionName: null },
        { isOwner: false, amount: 45, percentage: null, companionName: 'Alice' },
      ]);
      expect(() => BackupDataSchema.parse(result)).not.toThrow();
    });

    it('BKP-012c: an expense that is a booking cost names its booking, and the booking still exports its cost', async () => {
      mockPrisma.trip.findMany.mockResolvedValueOnce([{ id: 1 }]);
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 1,
        userId: 1,
        title: 'Cost Trip',
        description: null,
        startDate: '2026-04-01',
        endDate: '2026-04-14',
        status: 'Planned',
        privacyLevel: 'Private',
        locations: [],
        photos: [],
        activities: [
          { id: 5, name: 'Concert', costExpense: { amount: 80, currency: 'EUR', exchangeRate: null, baseAmount: null, baseCurrency: null } },
        ],
        transportation: [
          { id: 6, type: 'train', costExpense: null },
        ],
        lodging: [],
        journalEntries: [],
        photoAlbums: [],
        weatherData: [],
        tagAssignments: [],
        companionAssignments: [],
        checklists: [],
        languages: [],
        entityLinks: [],
        expenses: [
          {
            id: 10, description: 'Concert', category: 'activities', amount: 80, currency: 'EUR', date: null, notes: null,
            activityId: 5, transportationId: null, lodgingId: null, customItemId: null,
            splitMethod: null, paidByCompanion: null, splits: [], receiptPath: '/uploads/receipts/x.jpg',
          },
          {
            id: 11, description: 'Taxi', category: 'transportation', amount: 20, currency: 'EUR', date: null, notes: null,
            activityId: null, transportationId: null, lodgingId: null, customItemId: null,
            splitMethod: null, paidByCompanion: null, splits: [],
          },
        ],
      });

      const result = await createBackup(1);
      const trip = result.trips[0];

      // The booking exports its cost as before, and transportation now exports its id.
      expect(trip.activities![0]).toMatchObject({ id: 5, cost: 80, currency: 'EUR' });
      expect(trip.transportation![0]).toMatchObject({ id: 6, cost: null });
      // The expense of the booking carries the booking's id in this file; an ordinary expense has none.
      expect(trip.expenses![0]).toMatchObject({ booking: { type: 'activity', id: 5 }, receiptPath: '/uploads/receipts/x.jpg' });
      expect(trip.expenses![0]).not.toHaveProperty('activityId');
      expect(trip.expenses![1]).not.toHaveProperty('booking');
      expect(() => BackupDataSchema.parse(result)).not.toThrow();
    });

    it('accepts Decimal columns as the JSON strings they are downloaded as', () => {
      // Prisma returns Decimal objects, and a Decimal serialises to a string
      // ("41.8902"), not a number. That is what a backup file really contains,
      // so restore has to take it: found by restoring a real backup against a
      // real database, where every coordinate and cost was refused.
      const location = { name: 'Colosseum', latitude: '41.8902', longitude: '12.4922', children: [{ name: 'Arena', latitude: '41.8901', longitude: '12.4923' }] };
      const trip = {
        title: 'Rome',
        status: 'Planning',
        privacyLevel: 'Private',
        locations: [location],
        activities: [{ name: 'Tour', cost: '22.50' }],
        transportation: [{ type: 'train', cost: '60', calculatedDistance: '412.30', calculatedDuration: '118.5' }],
        lodging: [{ type: 'hotel', name: 'Hotel', cost: '480.00' }],
      };

      const parseTrip = (value: unknown) => BackupDataSchema.shape.trips.element.safeParse(value);
      const parsed = parseTrip(trip);
      if (!parsed.success) {
        // Only the coordinate/cost fields are under test; other required trip
        // fields may be missing from this minimal fixture.
        const paths = parsed.error.issues.map((issue) => issue.path.join('.'));
        expect(paths.filter((path) => /latitude|longitude|cost|calculated/.test(path))).toEqual([]);
      } else {
        expect(parsed.data.locations?.[0].latitude).toBe(41.8902);
        expect(parsed.data.activities?.[0].cost).toBe(22.5);
      }
    });
  });
});
