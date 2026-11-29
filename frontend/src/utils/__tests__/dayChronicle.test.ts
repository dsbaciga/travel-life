import { describe, it, expect } from 'vitest';
import {
  buildDayChronicle,
  filterChronicleBlocks,
  chronicleBlocksToAgendaItems,
} from '../dayChronicle';
import { deriveDefaultTripPhase } from '../../hooks/useTripPhase';
import { TripStatus } from '../../types/trip';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { JournalEntry } from '../../types/journalEntry';
import type { FoodLogEntry } from '../../types/foodLog';
import type { TripExpense } from '../../types/expense';

const resolveUtc = (tz: string | null | undefined) => tz || 'UTC';

describe('buildDayChronicle', () => {
  it('unifies activities, transport, lodging, journal, food, and standalone expenses in chronological order', () => {
    const activities: Activity[] = [
      {
        id: 1,
        tripId: 10,
        parentId: null,
        locationId: 5,
        name: 'Fushimi Inari',
        description: null,
        category: 'Sightseeing',
        allDay: false,
        startTime: '2026-10-14T07:00:00.000Z',
        endTime: null,
        timezone: 'UTC',
        cost: 0,
        currency: 'USD',
        bookingUrl: null,
        bookingReference: null,
        notes: 'Go early',
        dietaryTags: null,
        manualOrder: null,
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    ];

    const transportation: Transportation[] = [
      {
        id: 2,
        tripId: 10,
        type: 'train',
        fromLocationId: null,
        toLocationId: null,
        fromLocationName: 'Tokyo',
        toLocationName: 'Kyoto',
        departureTime: '2026-10-14T09:15:00.000Z',
        arrivalTime: null,
        startTimezone: 'UTC',
        endTimezone: 'UTC',
        carrier: 'JR',
        vehicleNumber: 'Nozomi 24',
        confirmationNumber: 'JR-123',
        loyaltyProgramId: null,
        cost: 92,
        currency: 'USD',
        notes: null,
        connectionGroupId: null,
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    ];

    const lodging: Lodging[] = [
      {
        id: 3,
        tripId: 10,
        locationId: null,
        type: 'hotel',
        name: 'Hotel The Mitsui',
        address: 'Kyoto',
        checkInDate: '2026-10-14T15:00:00.000Z',
        checkOutDate: '2026-10-17T11:00:00.000Z',
        timezone: 'UTC',
        confirmationNumber: 'MK-8821',
        loyaltyProgramId: null,
        cost: 420,
        currency: 'USD',
        bookingUrl: null,
        notes: null,
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    ];

    const journalEntries: JournalEntry[] = [
      {
        id: 4,
        tripId: 10,
        date: '2026-10-14T00:00:00.000Z',
        title: 'Lanterns in Gion',
        content: 'Quiet evening walk.',
        entryType: 'daily',
        mood: 'happy',
        weatherNotes: null,
        createdAt: '2026-10-14T22:00:00.000Z',
        updatedAt: '2026-10-14T22:00:00.000Z',
      },
    ];

    const foodLogs: FoodLogEntry[] = [
      {
        id: 5,
        tripId: 10,
        activityId: null,
        locationId: null,
        restaurantName: 'Gion Karyo',
        dish: 'Kaiseki',
        rating: 5,
        notes: 'Incredible',
        orderAgain: true,
        photos: [],
        createdAt: '2026-10-14T18:30:00.000Z',
        updatedAt: '2026-10-14T18:30:00.000Z',
      },
    ];

    const expenses: TripExpense[] = [
      {
        id: 6,
        tripId: 10,
        description: 'Matcha Tea',
        category: 'food',
        amount: 12,
        currency: 'USD',
        exchangeRate: null,
        baseAmount: 12,
        baseCurrency: 'USD',
        date: '2026-10-14',
        notes: null,
        paidBy: null,
        splitMethod: null,
        splits: [],
        createdAt: '2026-10-14T16:00:00.000Z',
        updatedAt: '2026-10-14T16:00:00.000Z',
      },
      // Booking-linked expense should be skipped to prevent duplicate display
      {
        id: 7,
        tripId: 10,
        description: 'Hotel cost mirror',
        category: 'lodging',
        amount: 420,
        currency: 'USD',
        exchangeRate: null,
        baseAmount: 420,
        baseCurrency: 'USD',
        date: '2026-10-14',
        notes: null,
        paidBy: null,
        splitMethod: null,
        splits: [],
        lodgingId: 3,
        createdAt: '2026-10-14T15:00:00.000Z',
        updatedAt: '2026-10-14T15:00:00.000Z',
      },
    ];

    const blocks = buildDayChronicle({
      activities,
      transportation,
      lodging,
      locations: [],
      locationLinks: [],
      journalEntries,
      foodLogs,
      expenses,
      dayKey: '2026-10-14',
      resolveTimezone: resolveUtc,
    });

    // 6 blocks total (linked expense #7 excluded)
    expect(blocks).toHaveLength(6);
    // Timed blocks come first in chronological order
    expect(blocks[0].key).toBe('activity-1');
    expect(blocks[1].key).toBe('transportation-2');
    expect(blocks[2].key).toBe('lodging-3-check-in');
    // Numbers are 1-based sequential
    expect(blocks.map((b) => b.number)).toEqual([1, 2, 3, 4, 5, 6]);

    // Lens filters work cleanly
    expect(filterChronicleBlocks(blocks, 'logistics')).toHaveLength(2);
    expect(filterChronicleBlocks(blocks, 'journal')).toHaveLength(1);
    expect(filterChronicleBlocks(blocks, 'money')).toHaveLength(3); // train 92, hotel 420, matcha 12

    // AgendaMap adapter preserves keys & numbers
    const agendaItems = chronicleBlocksToAgendaItems(blocks);
    expect(agendaItems).toHaveLength(6);
    expect(agendaItems[1].key).toBe('transportation-2');
  });
});

describe('deriveDefaultTripPhase', () => {
  it('selects go for IN_PROGRESS, relive for COMPLETED, and plan for PLANNING', () => {
    expect(
      deriveDefaultTripPhase({ status: TripStatus.IN_PROGRESS, startDate: null, endDate: null })
    ).toBe('go');
    expect(
      deriveDefaultTripPhase({ status: TripStatus.COMPLETED, startDate: null, endDate: null })
    ).toBe('relive');
    expect(
      deriveDefaultTripPhase({ status: TripStatus.PLANNING, startDate: '2027-05-01', endDate: '2027-05-10' })
    ).toBe('plan');
  });
});
