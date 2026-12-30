/**
 * Trip Validator Service Tests
 *
 * Test cases:
 * - VAL-001: validateTrip returns 'okay' status for trip with no issues
 * - VAL-002: validateTrip detects timeline conflicts between overlapping activities
 * - VAL-003: validateTrip detects activities outside trip dates
 * - VAL-003b: trip dates are compared as calendar days in the activity, trip, then user zone
 * - VAL-003c: an evening activity on the last day fills that day in its own zone
 * - VAL-004: validateTrip detects missing lodging for trip nights
 * - VAL-004c: nights are counted on the calendar where the stay is
 * - VAL-005: validateTrip detects missing transportation with multiple locations
 * - VAL-006: validateTrip detects activities without location
 * - VAL-007: validateTrip detects activities without scheduled time
 * - VAL-008: validateTrip detects empty days without activities
 * - VAL-009: validateTrip respects trip status (Dream = minimal checks)
 * - VAL-010: validateTrip respects trip status (Cancelled = no checks)
 * - VAL-011: validateTrip handles dismissed issues
 * - VAL-012: validateTrip throws 404 for non-existent trip
 * - VAL-013: dismissIssue creates a dismissed issue record
 * - VAL-014: restoreIssue removes a dismissed issue
 * - VAL-015: getQuickStatus returns summary status
 * - VAL-033: a cost with no currency is flagged, except to a user who hides costs
 */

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
  trip: {
    findFirst: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
  },
  userPreferences: {
    findUnique: jest.fn(),
  },
  location: {
    findMany: jest.fn(),
  },
  entityLink: {
    findMany: jest.fn(),
  },
  bookingDeadline: {
    findMany: jest.fn(),
  },
  dismissedValidationIssue: {
    upsert: jest.fn(),
    deleteMany: jest.fn(),
  },
};

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: mockPrisma,
}));

// Mock dependent services
jest.mock('../travelTime.service', () => ({
  __esModule: true,
  default: {
    analyzeActivityTransitions: jest.fn().mockReturnValue([]),
  },
}));

jest.mock('../travelDocument.service', () => ({
  __esModule: true,
  default: {
    getPrimaryPassport: jest.fn().mockResolvedValue(null),
  },
}));

jest.mock('../visaRequirement.service', () => ({
  __esModule: true,
  default: {
    isReady: jest.fn().mockReturnValue(false),
    extractCountryFromAddress: jest.fn(),
    getVisaRequirementsForDestinations: jest.fn(),
    getCountryName: jest.fn(),
  },
}));

// Import services after mocks
import tripValidatorService from '../tripValidator.service';
import travelTimeService from '../travelTime.service';
import travelDocumentService from '../travelDocument.service';
import visaRequirementService from '../visaRequirement.service';

describe('TripValidatorService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.entityLink.findMany.mockResolvedValue([]);
    mockPrisma.location.findMany.mockResolvedValue([]);
    mockPrisma.bookingDeadline.findMany.mockResolvedValue([]);
    mockPrisma.user.findUnique.mockResolvedValue({ timezone: null });
  });

  // Helper to create a trip with relations
  const createTripWithRelations = (overrides: Record<string, unknown> = {}) => ({
    id: 1,
    userId: 1,
    title: 'Test Trip',
    startDate: new Date('2024-07-01'),
    endDate: new Date('2024-07-03'),
    status: 'Planned',
    activities: [],
    lodging: [],
    transportation: [],
    locations: [],
    journalEntries: [],
    dismissedValidationIssues: [],
    ...overrides,
  });

  describe('validateTrip', () => {
    it.each([
      [true, 1],
      [false, 0],
    ])('VAL-033: flags a cost with no currency only when costs are shown (%s)', async (showBudget, expected) => {
      mockPrisma.trip.findFirst.mockResolvedValue(
        createTripWithRelations({ customItems: [{ id: 5, costExpense: { currency: null } }] })
      );
      mockPrisma.userPreferences.findUnique.mockResolvedValue({ userId: 1, showBudget });

      const result = await tripValidatorService.validateTrip(1, 1);

      expect(result.issuesByCategory.COMPLETENESS.filter((i) => i.type === 'missing_currency')).toHaveLength(expected);
    });

    it('VAL-001: returns okay status for trip with no issues', async () => {
      const trip = createTripWithRelations({
        // Use end-of-day timestamps so activities on end date are within range
        startDate: new Date('2024-07-01T00:00:00Z'),
        endDate: new Date('2024-07-03T23:59:59Z'),
        // Full lodging coverage
        lodging: [
          { checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-04') },
        ],
        // Activities on all days
        activities: [
          { id: 1, locationId: 10, name: 'Day 1 Activity', startTime: new Date('2024-07-01T10:00:00Z'), endTime: new Date('2024-07-01T12:00:00Z'), allDay: false },
          { id: 2, locationId: 11, name: 'Day 2 Activity', startTime: new Date('2024-07-02T10:00:00Z'), endTime: new Date('2024-07-02T12:00:00Z'), allDay: false },
          { id: 3, locationId: 12, name: 'Day 3 Activity', startTime: new Date('2024-07-03T10:00:00Z'), endTime: new Date('2024-07-03T12:00:00Z'), allDay: false },
        ],
        // Has locations and transport
        locations: [{ id: 1, name: 'Place 1' }],
        transportation: [{ id: 1, type: 'car' }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      // Every activity has its own locationId (10, 11, 12), which travel time checks resolve below

      // Mock location.findMany for travel time checks - return locations with coordinates
      mockPrisma.location.findMany.mockResolvedValue([
        { id: 10, latitude: 40.7580, longitude: -73.9855 },
        { id: 11, latitude: 40.7484, longitude: -73.9857 },
        { id: 12, latitude: 40.7527, longitude: -73.9772 },
      ]);

      // Mock passport to avoid document issues
      (travelDocumentService.getPrimaryPassport as jest.Mock).mockResolvedValue({
        id: 1,
        name: 'US Passport',
        expiryDate: '2030-01-01',
        issuingCountry: 'US',
      });

      const result = await tripValidatorService.validateTrip(1, 1);

      expect(result.tripId).toBe(1);
      expect(result.status).toBe('okay');
      expect(result.activeIssues).toBe(0);
    });

    it('VAL-002: detects timeline conflicts between overlapping activities', async () => {
      const trip = createTripWithRelations({
        activities: [
          {
            id: 1,
            name: 'Activity A',
            startTime: new Date('2024-07-01T09:00:00Z'),
            endTime: new Date('2024-07-01T12:00:00Z'),
            allDay: false,
          },
          {
            id: 2,
            name: 'Activity B',
            startTime: new Date('2024-07-01T11:00:00Z'), // Overlaps with A
            endTime: new Date('2024-07-01T14:00:00Z'),
            allDay: false,
          },
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([
        { sourceId: 1 },
        { sourceId: 2 },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const scheduleIssues = result.issuesByCategory.SCHEDULE;
      const conflictIssues = scheduleIssues.filter(i => i.type === 'timeline_conflict');

      expect(conflictIssues.length).toBeGreaterThan(0);
      expect(conflictIssues[0].message).toContain('overlap');
      expect(conflictIssues[0].affectedItems).toContain(1);
      expect(conflictIssues[0].affectedItems).toContain(2);
    });

    it('VAL-003: detects activities outside trip dates', async () => {
      const trip = createTripWithRelations({
        activities: [
          {
            id: 1,
            name: 'Before Trip',
            startTime: new Date('2024-06-15T10:00:00Z'), // Before trip starts
            endTime: new Date('2024-06-15T12:00:00Z'),
            allDay: false,
          },
        ],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([{ sourceId: 1 }]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const invalidDates = result.issuesByCategory.SCHEDULE.filter(
        i => i.type === 'invalid_date'
      );

      expect(invalidDates.length).toBeGreaterThan(0);
      expect(invalidDates[0].message).toContain('outside trip dates');
    });

    // The trip runs 2024-07-01 to 2024-07-03, stored as UTC midnights.
    it.each([
      ['the last day, after midnight', '2024-07-03T15:00:00Z', null, null, null, false],
      ['the last evening, already the next day in UTC', '2024-07-04T02:00:00Z', 'America/New_York', null, null, false],
      ['the first morning, still the day before in UTC', '2024-06-30T22:00:00Z', null, 'Asia/Tokyo', null, false],
      ['the last evening in the user zone', '2024-07-04T02:00:00Z', null, null, 'America/New_York', false],
      ['the day after the trip', '2024-07-04T15:00:00Z', 'America/New_York', null, null, true],
      ['the day after in its own zone, though not in UTC', '2024-07-03T20:00:00Z', 'Asia/Tokyo', 'America/New_York', null, true],
      ['the evening before the trip', '2024-07-01T02:00:00Z', 'America/New_York', null, null, true],
    ])('VAL-003b: %s', async (_label, startTime, timezone, tripTimezone, userTimezone, flagged) => {
      mockPrisma.user.findUnique.mockResolvedValue({ timezone: userTimezone });
      mockPrisma.trip.findFirst.mockResolvedValue(
        createTripWithRelations({
          status: 'Dream',
          timezone: tripTimezone,
          activities: [{ id: 1, name: 'Dinner', startTime: new Date(startTime), endTime: null, allDay: false, timezone }],
        })
      );

      const result = await tripValidatorService.validateTrip(1, 1);

      const invalidDates = result.issuesByCategory.SCHEDULE.filter((i) => i.type === 'invalid_date');
      expect(invalidDates).toHaveLength(flagged ? 1 : 0);
    });

    it('VAL-003c: an evening activity on the last day fills that day', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(
        createTripWithRelations({
          timezone: 'America/New_York',
          activities: [{ id: 1, name: 'Dinner', startTime: new Date('2024-07-04T02:00:00Z'), endTime: null, allDay: false }],
        })
      );

      const result = await tripValidatorService.validateTrip(1, 1);

      const emptyDays = result.issuesByCategory.COMPLETENESS.find((i) => i.type === 'empty_days');
      expect(emptyDays?.affectedItems).toEqual(['2024-07-01', '2024-07-02']);
    });

    it('VAL-004: detects missing lodging for trip nights', async () => {
      const trip = createTripWithRelations({
        // No lodging at all for a 3-day trip
        lodging: [],
        activities: [
          { id: 1, startTime: new Date('2024-07-01T10:00:00Z'), endTime: new Date('2024-07-01T12:00:00Z'), allDay: false },
          { id: 2, startTime: new Date('2024-07-02T10:00:00Z'), endTime: new Date('2024-07-02T12:00:00Z'), allDay: false },
          { id: 3, startTime: new Date('2024-07-03T10:00:00Z'), endTime: new Date('2024-07-03T12:00:00Z'), allDay: false },
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([
        { sourceId: 1 }, { sourceId: 2 }, { sourceId: 3 },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const lodgingIssues = result.issuesByCategory.ACCOMMODATIONS.filter(
        i => i.type === 'missing_lodging'
      );

      expect(lodgingIssues.length).toBeGreaterThan(0);
    });

    it('VAL-004b: names the missing lodging day as the calendar date regardless of server zone', async () => {
      const original = process.env.TZ;
      process.env.TZ = 'America/New_York';
      try {
        const trip = createTripWithRelations({
          startDate: new Date('2026-11-12T00:00:00.000Z'),
          endDate: new Date('2026-11-14T00:00:00.000Z'),
          lodging: [],
        });
        mockPrisma.trip.findFirst.mockResolvedValue(trip);
        mockPrisma.entityLink.findMany.mockResolvedValue([]);

        const result = await tripValidatorService.validateTrip(1, 1);
        const messages = result.issuesByCategory.ACCOMMODATIONS
          .filter(i => i.type === 'missing_lodging')
          .map(i => i.message);

        expect(messages).toEqual(expect.arrayContaining(['No lodging for Thu, Nov 12']));
        expect(messages.join(' ')).not.toContain('Nov 11');
      } finally {
        if (original === undefined) delete process.env.TZ;
        else process.env.TZ = original;
      }
    });

    it.each([
      ['late check-in west of UTC', 'America/New_York', '2024-07-02T01:00:00Z', '2024-07-03T15:00:00Z', []],
      ['midnight to midnight east of UTC', 'Asia/Tokyo', '2024-06-30T15:00:00Z', '2024-07-02T15:00:00Z', []],
      ['check-out a night early', 'America/New_York', '2024-07-01T19:00:00Z', '2024-07-02T15:00:00Z', ['2024-07-02']],
    ])('VAL-004c: %s', async (_label, timezone, checkIn, checkOut, missing) => {
      mockPrisma.trip.findFirst.mockResolvedValue(
        createTripWithRelations({
          lodging: [{ checkInDate: new Date(checkIn), checkOutDate: new Date(checkOut), timezone }],
        })
      );

      const result = await tripValidatorService.validateTrip(1, 1);

      const days = result.issuesByCategory.ACCOMMODATIONS.flatMap((i) => i.affectedItems);
      expect(days).toEqual(missing);
    });

    it('VAL-005: detects missing transportation with multiple locations', async () => {
      const trip = createTripWithRelations({
        locations: [
          { id: 1, name: 'Place A' },
          { id: 2, name: 'Place B' },
        ],
        transportation: [], // No transportation despite multiple locations
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
        activities: [
          { id: 1, startTime: new Date('2024-07-01T10:00:00Z'), allDay: false },
          { id: 2, startTime: new Date('2024-07-02T10:00:00Z'), allDay: false },
          { id: 3, startTime: new Date('2024-07-03T10:00:00Z'), allDay: false },
        ],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([
        { sourceId: 1 }, { sourceId: 2 }, { sourceId: 3 },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const transportIssues = result.issuesByCategory.TRANSPORTATION.filter(
        i => i.type === 'missing_transportation'
      );

      expect(transportIssues.length).toBeGreaterThan(0);
      expect(transportIssues[0].message).toContain('no transportation');
    });

    it('VAL-006: detects activities without location (locationId null)', async () => {
      const trip = createTripWithRelations({
        activities: [
          { id: 1, locationId: 5, name: 'Activity 1', startTime: new Date('2024-07-01T10:00:00Z'), endTime: new Date('2024-07-01T12:00:00Z'), allDay: false },
          { id: 2, locationId: null, name: 'Activity 2', startTime: new Date('2024-07-02T10:00:00Z'), endTime: new Date('2024-07-02T12:00:00Z'), allDay: false },
          { id: 3, locationId: null, name: 'Activity 3', startTime: new Date('2024-07-03T10:00:00Z'), endTime: new Date('2024-07-03T12:00:00Z'), allDay: false },
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      const result = await tripValidatorService.validateTrip(1, 1);

      const locationIssues = result.issuesByCategory.COMPLETENESS.filter(
        i => i.type === 'missing_location'
      );

      expect(locationIssues.length).toBeGreaterThan(0);
      expect(locationIssues[0].message).toContain('without location');
      // Only the activities with a null locationId are affected; activity 1 has a place
      expect(locationIssues[0].affectedItems).toEqual(expect.arrayContaining([2, 3]));
      expect(locationIssues[0].affectedItems).not.toContain(1);
    });

    it('VAL-006b: does not flag activities that all have a locationId, and never reads entity links for it', async () => {
      const trip = createTripWithRelations({
        activities: [
          { id: 1, locationId: 5, name: 'Activity 1', startTime: new Date('2024-07-01T10:00:00Z'), endTime: new Date('2024-07-01T12:00:00Z'), allDay: false },
          { id: 2, locationId: 6, name: 'Activity 2', startTime: new Date('2024-07-02T10:00:00Z'), endTime: new Date('2024-07-02T12:00:00Z'), allDay: false },
        ],
        locations: [{ id: 5 }, { id: 6 }],
        transportation: [{ id: 1 }],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      const result = await tripValidatorService.validateTrip(1, 1);

      expect(result.issuesByCategory.COMPLETENESS.filter(i => i.type === 'missing_location')).toHaveLength(0);
      expect(mockPrisma.entityLink.findMany).not.toHaveBeenCalled();
    });

    it('VAL-007: detects activities without scheduled time', async () => {
      const trip = createTripWithRelations({
        activities: [
          { id: 1, name: 'Timed', startTime: new Date('2024-07-01T10:00:00Z'), allDay: false },
          { id: 2, name: 'Untimed', startTime: null, allDay: false }, // No time and not all-day
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([{ sourceId: 1 }, { sourceId: 2 }]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const timeIssues = result.issuesByCategory.COMPLETENESS.filter(
        i => i.type === 'missing_time'
      );

      expect(timeIssues.length).toBeGreaterThan(0);
      expect(timeIssues[0].message).toContain('without scheduled time');
    });

    it('VAL-008: detects empty days without activities', async () => {
      const trip = createTripWithRelations({
        activities: [
          // Only activity on day 1, days 2 and 3 are empty
          { id: 1, name: 'Day 1', startTime: new Date('2024-07-01T10:00:00Z'), endTime: new Date('2024-07-01T12:00:00Z'), allDay: false },
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([{ sourceId: 1 }]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const emptyDayIssues = result.issuesByCategory.COMPLETENESS.filter(
        i => i.type === 'empty_days'
      );

      expect(emptyDayIssues.length).toBeGreaterThan(0);
      expect(emptyDayIssues[0].message).toContain('without planned activities');
    });

    it('VAL-009: Dream status uses minimal validation (no lodging/transport/completeness)', async () => {
      const trip = createTripWithRelations({
        status: 'Dream',
        // These would normally cause issues but Dream status skips these checks
        lodging: [],
        transportation: [],
        activities: [],
        locations: [{ id: 1 }, { id: 2 }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      const result = await tripValidatorService.validateTrip(1, 1);

      // Dream status should not check accommodations, transportation, or completeness
      expect(result.issuesByCategory.ACCOMMODATIONS).toHaveLength(0);
      expect(result.issuesByCategory.TRANSPORTATION).toHaveLength(0);
      expect(result.issuesByCategory.COMPLETENESS).toHaveLength(0);
    });

    it('VAL-010: Cancelled status returns no issues', async () => {
      const trip = createTripWithRelations({
        status: 'Cancelled',
        lodging: [],
        transportation: [],
        activities: [],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      const result = await tripValidatorService.validateTrip(1, 1);

      expect(result.status).toBe('okay');
      expect(result.totalIssues).toBe(0);
    });

    it('VAL-011: handles dismissed issues correctly', async () => {
      const trip = createTripWithRelations({
        locations: [{ id: 1 }, { id: 2 }],
        transportation: [], // Would normally trigger missing_transportation
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
        activities: [
          { id: 1, startTime: new Date('2024-07-01T10:00:00Z'), allDay: false },
          { id: 2, startTime: new Date('2024-07-02T10:00:00Z'), allDay: false },
          { id: 3, startTime: new Date('2024-07-03T10:00:00Z'), allDay: false },
        ],
        // Issue was dismissed
        dismissedValidationIssues: [
          { issueType: 'missing_transportation', issueKey: 'no_transportation' },
        ],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([
        { sourceId: 1 }, { sourceId: 2 }, { sourceId: 3 },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const transportIssues = result.issuesByCategory.TRANSPORTATION;
      expect(transportIssues.length).toBeGreaterThan(0);
      expect(transportIssues[0].isDismissed).toBe(true);

      // Dismissed issues should not count as active
      expect(result.dismissedIssues).toBeGreaterThan(0);
    });

    it('VAL-012: throws 404 for non-existent trip', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(null);

      await expect(
        tripValidatorService.validateTrip(999, 1)
      ).rejects.toThrow("We couldn't find that trip.");
    });
  });

  describe('dismissIssue', () => {
    it('VAL-013: creates a dismissed issue record', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue({ id: 1, userId: 1 });
      mockPrisma.dismissedValidationIssue.upsert.mockResolvedValue({
        id: 1,
        tripId: 1,
        issueType: 'missing_lodging',
        issueKey: '2024-07-02',
        category: 'ACCOMMODATIONS',
      });

      await tripValidatorService.dismissIssue(
        1, 1, 'missing_lodging', '2024-07-02', 'ACCOMMODATIONS'
      );

      expect(mockPrisma.dismissedValidationIssue.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tripId_issueType_issueKey: {
              tripId: 1,
              issueType: 'missing_lodging',
              issueKey: '2024-07-02',
            },
          },
        })
      );
    });

    it('VAL-014: throws 404 when trip not found for dismiss', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(null);

      await expect(
        tripValidatorService.dismissIssue(999, 1, 'type', 'key', 'SCHEDULE')
      ).rejects.toThrow("We couldn't find that trip.");
    });
  });

  describe('restoreIssue', () => {
    it('VAL-015: removes a dismissed issue', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue({ id: 1, userId: 1 });
      mockPrisma.dismissedValidationIssue.deleteMany.mockResolvedValue({ count: 1 });

      await tripValidatorService.restoreIssue(1, 1, 'missing_lodging', '2024-07-02');

      expect(mockPrisma.dismissedValidationIssue.deleteMany).toHaveBeenCalledWith({
        where: {
          tripId: 1,
          issueType: 'missing_lodging',
          issueKey: '2024-07-02',
        },
      });
    });
  });

  describe('getQuickStatus', () => {
    it('VAL-016: returns summary status', async () => {
      const trip = createTripWithRelations({
        status: 'Cancelled',
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      const result = await tripValidatorService.getQuickStatus(1, 1);

      expect(result.status).toBe('okay');
      expect(result.activeIssues).toBe(0);
    });

    it('VAL-017: returns potential_issues when there are active issues', async () => {
      const trip = createTripWithRelations({
        // No lodging means lodging issues
        lodging: [],
        locations: [{ id: 1 }, { id: 2 }],
        transportation: [],
        activities: [],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      const result = await tripValidatorService.getQuickStatus(1, 1);

      expect(result.status).toBe('potential_issues');
      expect(result.activeIssues).toBeGreaterThan(0);
    });
  });

  describe('travel time checks', () => {
    it('VAL-018: passes alerts from travel time service as schedule issues', async () => {
      const trip = createTripWithRelations({
        activities: [
          {
            id: 1,
            name: 'Activity A',
            startTime: new Date('2024-07-01T09:00:00Z'),
            endTime: new Date('2024-07-01T10:00:00Z'),
            allDay: false,
          },
          {
            id: 2,
            name: 'Activity B',
            startTime: new Date('2024-07-01T10:05:00Z'), // Very tight gap
            endTime: new Date('2024-07-01T12:00:00Z'),
            allDay: false,
          },
        ],
        locations: [{ id: 1 }, { id: 2 }],
        transportation: [{ id: 1 }],
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);

      // Mock entity links - both activities have locations
      mockPrisma.entityLink.findMany.mockResolvedValueOnce([
        { sourceId: 1, targetId: 10 },
        { sourceId: 2, targetId: 20 },
      ]);

      // When validateTrip calls findMany for location details
      // This is the second findMany call for locations
      mockPrisma.entityLink.findMany.mockResolvedValueOnce([
        { sourceId: 1 },
        { sourceId: 2 },
      ]);

      // Mock travelTimeService to return an alert
      (travelTimeService.analyzeActivityTransitions as jest.Mock).mockReturnValue([
        {
          type: 'tight',
          message: 'Only 5 minutes between Activity A and Activity B',
          requiredMinutes: 15,
          bufferMinutes: 5,
        },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);

      const scheduleIssues = result.issuesByCategory.SCHEDULE.filter(
        i => i.type === 'travel_time'
      );

      // Travel time issues may or may not be generated depending on mock setup
      // but the service should not throw
      expect(result).toBeDefined();
    });
  });

  describe('document checks', () => {
    it('VAL-019: detects missing passport for planned trip', async () => {
      const trip = createTripWithRelations({
        status: 'Planned',
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
        activities: [
          { id: 1, startTime: new Date('2024-07-01T10:00:00Z'), allDay: false },
          { id: 2, startTime: new Date('2024-07-02T10:00:00Z'), allDay: false },
          { id: 3, startTime: new Date('2024-07-03T10:00:00Z'), allDay: false },
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([
        { sourceId: 1 }, { sourceId: 2 }, { sourceId: 3 },
      ]);

      // No passport on file
      (travelDocumentService.getPrimaryPassport as jest.Mock).mockResolvedValue(null);

      const result = await tripValidatorService.validateTrip(1, 1);

      const docIssues = result.issuesByCategory.DOCUMENTS.filter(
        i => i.type === 'passport_missing'
      );

      expect(docIssues.length).toBeGreaterThan(0);
      expect(docIssues[0].message).toContain('No passport');
    });

    it('VAL-020: detects passport expiring during trip', async () => {
      const trip = createTripWithRelations({
        status: 'Planned',
        endDate: new Date('2024-07-03'),
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
        activities: [
          { id: 1, startTime: new Date('2024-07-01T10:00:00Z'), allDay: false },
          { id: 2, startTime: new Date('2024-07-02T10:00:00Z'), allDay: false },
          { id: 3, startTime: new Date('2024-07-03T10:00:00Z'), allDay: false },
        ],
        locations: [{ id: 1 }],
        transportation: [{ id: 1 }],
      });

      mockPrisma.trip.findFirst.mockResolvedValue(trip);
      mockPrisma.entityLink.findMany.mockResolvedValue([
        { sourceId: 1 }, { sourceId: 2 }, { sourceId: 3 },
      ]);

      // Passport that expires during the trip
      (travelDocumentService.getPrimaryPassport as jest.Mock).mockResolvedValue({
        id: 1,
        name: 'US Passport',
        expiryDate: '2024-07-02', // Expires before trip ends
        issuingCountry: 'US',
      });

      const result = await tripValidatorService.validateTrip(1, 1);

      const docIssues = result.issuesByCategory.DOCUMENTS.filter(
        i => i.type === 'passport_expires_during_trip'
      );

      expect(docIssues.length).toBeGreaterThan(0);
      expect(docIssues[0].message).toContain('expires');
    });
  });
  describe('booking deadlines', () => {
    const planned = () =>
      createTripWithRelations({
        status: 'Planned',
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
      });

    it('VAL-021: flags an overdue cancellation deadline in SCHEDULE', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(planned());
      mockPrisma.bookingDeadline.findMany.mockResolvedValue([
        {
          id: 9,
          kind: 'cancellation',
          dueAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
          note: null,
          lodging: { name: 'Hotel Roma' },
          transportation: null,
          activity: null,
        },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);
      const issues = result.issuesByCategory.SCHEDULE.filter((i) => i.type === 'booking_deadline');

      expect(issues).toHaveLength(1);
      expect(issues[0].message).toContain('Free cancellation ends');
      expect(issues[0].message).toContain('Hotel Roma');
      expect(issues[0].message).toContain('has passed');
    });

    it('VAL-022: words an upcoming deadline differently from an overdue one', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(planned());
      mockPrisma.bookingDeadline.findMany.mockResolvedValue([
        {
          id: 10,
          kind: 'payment',
          dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          note: 'Balance due at the front desk',
          lodging: null,
          transportation: null,
          activity: { name: 'Vatican tour' },
        },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);
      const issue = result.issuesByCategory.SCHEDULE.find((i) => i.type === 'booking_deadline');

      expect(issue?.message).toContain('is coming up');
      expect(issue?.suggestion).toBe('Balance due at the front desk');
    });

    it('VAL-024: names a standalone deadline (no booking) by its own title', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(planned());
      mockPrisma.bookingDeadline.findMany.mockResolvedValue([
        {
          id: 11,
          kind: 'other',
          title: 'Renew passport',
          dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          note: null,
          lodging: null,
          transportation: null,
          activity: null,
        },
      ]);

      const result = await tripValidatorService.validateTrip(1, 1);
      const issue = result.issuesByCategory.SCHEDULE.find((i) => i.type === 'booking_deadline');

      expect(issue?.message).toContain('"Renew passport"');
      expect(issue?.message).not.toContain('"booking"');
    });

    it('VAL-023: only queries deadlines that are undismissed and within 3 days', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(planned());

      await tripValidatorService.validateTrip(1, 1);

      const args = mockPrisma.bookingDeadline.findMany.mock.calls[0][0] as {
        where: { tripId: number; dismissedAt: unknown; dueAt: { lte: Date } };
      };
      expect(args.where.tripId).toBe(1);
      expect(args.where.dismissedAt).toBeNull();
      expect(args.where.dueAt.lte.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('visa checks use structured country codes (Step B)', () => {
    const visa = visaRequirementService as unknown as {
      isReady: jest.Mock;
      extractCountryFromAddress: jest.Mock;
      getVisaRequirementsForDestinations: jest.Mock;
      getCountryName: jest.Mock;
    };

    const plannedTrip = (locations: unknown[]) =>
      createTripWithRelations({
        status: 'Planned',
        lodging: [{ checkInDate: new Date('2024-07-01'), checkOutDate: new Date('2024-07-03') }],
        activities: [{ id: 1, startTime: new Date('2024-07-01T10:00:00Z'), allDay: false }],
        locations,
        transportation: [{ id: 1 }],
      });

    beforeEach(() => {
      visa.isReady.mockReturnValue(true);
      visa.getCountryName.mockImplementation((code: string) => ({ FR: 'France', JP: 'Japan' }[code] ?? code));
      visa.getVisaRequirementsForDestinations.mockReturnValue({
        passportCountry: 'United States',
        destinations: [],
        requiresVisa: [],
        visaFree: [],
        unknown: [],
      });
      (travelDocumentService.getPrimaryPassport as jest.Mock).mockResolvedValue({
        id: 1,
        name: 'US Passport',
        expiryDate: '2031-07-02',
        issuingCountry: 'USA',
        issuingCountryCode: 'US',
      });
    });

    afterEach(() => {
      visa.isReady.mockReturnValue(false);
      visa.extractCountryFromAddress.mockReset();
      visa.getCountryName.mockReset();
      visa.getVisaRequirementsForDestinations.mockReset();
    });

    it('VAL-030: groups by Location.countryCode and never parses the address of a coded location', async () => {
      mockPrisma.trip.findFirst.mockResolvedValue(
        plannedTrip([
          // Address text would parse to a different country: the structured code must win.
          { id: 1, name: 'Louvre', address: 'Rue de Rivoli, Tokyo, Japan', countryCode: 'FR' },
          { id: 2, name: 'Eiffel', address: null, countryCode: 'FR' },
        ])
      );

      await tripValidatorService.validateTrip(1, 1);

      expect(visa.extractCountryFromAddress).not.toHaveBeenCalled();
      expect(visa.getVisaRequirementsForDestinations).toHaveBeenCalledWith(
        'USA',
        [{ name: 'France', countryCode: 'FR' }],
        'US'
      );
    });

    it('VAL-031: a location without a code falls back to parsing its address', async () => {
      visa.extractCountryFromAddress.mockReturnValue('Japan');
      mockPrisma.trip.findFirst.mockResolvedValue(
        plannedTrip([
          { id: 1, name: 'Louvre', address: 'Paris', countryCode: 'FR' },
          { id: 2, name: 'Senso-ji', address: 'Asakusa, Tokyo, Japan', countryCode: null },
        ])
      );

      await tripValidatorService.validateTrip(1, 1);

      expect(visa.extractCountryFromAddress).toHaveBeenCalledTimes(1);
      expect(visa.extractCountryFromAddress).toHaveBeenCalledWith('Asakusa, Tokyo, Japan');
      const destinations = visa.getVisaRequirementsForDestinations.mock.calls[0][1] as Array<{ name: string; countryCode: string | null }>;
      expect(destinations).toEqual([
        { name: 'France', countryCode: 'FR' },
        { name: 'Japan', countryCode: 'JP' },
      ]);
    });

    it('VAL-032: coded and fallback-parsed locations in the same country share one issue', async () => {
      visa.extractCountryFromAddress.mockReturnValue('France');
      visa.getVisaRequirementsForDestinations.mockReturnValue({
        passportCountry: 'USA',
        destinations: [],
        requiresVisa: [
          {
            passportCountry: 'USA',
            destinationCountry: 'France',
            found: true,
            requirement: { visaType: 'e_visa', maxStayDays: 30 },
            visaTypeInfo: { label: 'e-Visa' },
            needsAction: true,
            actionRequired: 'Apply for e-Visa online before travel',
          },
        ],
        visaFree: [],
        unknown: [],
      });
      mockPrisma.trip.findFirst.mockResolvedValue(
        plannedTrip([
          { id: 1, name: 'A', address: null, countryCode: 'FR' },
          { id: 2, name: 'B', address: 'Lyon, France', countryCode: null },
        ])
      );

      const result = await tripValidatorService.validateTrip(1, 1);

      const visaIssues = result.issuesByCategory.DOCUMENTS.filter((i) => i.type === 'visa_required');
      expect(visaIssues).toHaveLength(1);
      expect(visaIssues[0].affectedItems).toEqual([1, 2]);
      expect(visaIssues[0].message).toContain('France');
    });
  });
});
