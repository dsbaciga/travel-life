import { describe, it, expect } from 'vitest';
import {
  buildDayChronicle,
  buildUnscheduledChronicle,
  filterChronicleBlocks,
  chronicleBlocksToAgendaItems,
  chronicleBlockKey,
} from '../dayChronicle';
import { deriveDefaultTripPhase } from '../../hooks/useTripPhase';
import { TripStatus } from '../../types/trip';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { JournalEntry } from '../../types/journalEntry';
import type { FoodLogEntry } from '../../types/foodLog';
import type { TripExpense } from '../../types/expense';
import type { Location } from '../../types/location';
import type { CustomItem } from '../../types/customItem';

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
        date: '2026-10-14',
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

describe('buildDayChronicle details', () => {
  const base = {
    locations: [],
    locationLinks: [],
    journalEntries: [],
    foodLogs: [],
    expenses: [],
    activities: [],
    transportation: [],
    lodging: [],
    resolveTimezone: resolveUtc,
  };

  const stay = (overrides: Partial<Lodging> = {}): Lodging =>
    ({
      id: 3,
      tripId: 10,
      locationId: null,
      type: 'hotel',
      name: 'Hotel Alfama',
      address: null,
      checkInDate: '2026-10-14T15:00:00.000Z',
      checkOutDate: '2026-10-17T11:00:00.000Z',
      timezone: 'UTC',
      confirmationNumber: null,
      loyaltyProgramId: null,
      cost: 450,
      currency: 'EUR',
      bookingUrl: null,
      notes: null,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      ...overrides,
    }) as Lodging;

  it('tags each stay block with its role and keeps the real cost on raw', () => {
    const roleOf = (dayKey: string) =>
      buildDayChronicle({ ...base, lodging: [stay()], dayKey }).map((b) => b.stayRole);
    expect(roleOf('2026-10-14')).toEqual(['check-in']);
    expect(roleOf('2026-10-15')).toEqual(['staying']);
    expect(roleOf('2026-10-17')).toEqual(['check-out']);

    const [checkOut] = buildDayChronicle({ ...base, lodging: [stay()], dayKey: '2026-10-17' });
    expect(checkOut.cost).toBeNull();
    expect(checkOut.raw).toMatchObject({
      cost: 450,
      currency: 'EUR',
      start: '2026-10-17T11:00:00.000Z',
    });
  });

  it('shows both blocks when a stay checks in and out on the same day', () => {
    const blocks = buildDayChronicle({
      ...base,
      lodging: [
        stay({ checkInDate: '2026-10-14T09:00:00.000Z', checkOutDate: '2026-10-14T20:00:00.000Z' }),
      ],
      dayKey: '2026-10-14',
    });
    expect(blocks.map((b) => b.stayRole)).toEqual(['check-in', 'check-out']);
  });

  it('pins a flight placed by route coordinates', () => {
    const flight = {
      id: 2,
      tripId: 10,
      type: 'flight',
      fromLocationId: null,
      toLocationId: null,
      fromLocationName: 'LIS',
      toLocationName: 'OPO',
      departureTime: '2026-10-14T09:00:00.000Z',
      startTimezone: 'UTC',
      route: { from: { latitude: 38.77, longitude: -9.13 }, to: { latitude: 41.24, longitude: -8.68 } },
    } as unknown as Transportation;
    const [block] = buildDayChronicle({ ...base, transportation: [flight], dayKey: '2026-10-14' });
    expect(block.point).toEqual({ latitude: 38.77, longitude: -9.13 });
    expect(block.endPoint).toEqual({ latitude: 41.24, longitude: -8.68 });
  });

  it('sorts timed blocks by instant, not by string', () => {
    const act = (id: number, startTime: string): Activity =>
      ({
        id,
        tripId: 10,
        name: `A${id}`,
        allDay: false,
        startTime,
        timezone: 'UTC',
        notes: null,
        description: null,
        category: null,
        cost: null,
        currency: null,
        bookingReference: null,
        locationId: null,
      }) as unknown as Activity;
    // 10:00+01:00 is 09:00Z, earlier than 09:30Z, but sorts after it as a string.
    const blocks = buildDayChronicle({
      ...base,
      activities: [act(1, '2026-10-14T10:00:00+01:00'), act(2, '2026-10-14T09:30:00.000Z')],
      dayKey: '2026-10-14',
    });
    expect(blocks.map((b) => b.entityId)).toEqual([1, 2]);
  });

  it('keeps the restaurant and dish apart on raw and avoids an em dash in the title', () => {
    const meal = {
      id: 5,
      tripId: 10,
      activityId: null,
      locationId: null,
      restaurantName: 'Gion Karyo',
      dish: 'Kaiseki',
      rating: 4,
      notes: 'Great',
      orderAgain: false,
      date: '2026-10-14',
      photos: [],
      createdAt: '2026-10-14T18:30:00.000Z',
      updatedAt: '2026-10-14T18:30:00.000Z',
    } as FoodLogEntry;
    const [block] = buildDayChronicle({ ...base, foodLogs: [meal], dayKey: '2026-10-14' });
    expect(block.title).toBe('Kaiseki at Gion Karyo');
    expect(block.raw).toMatchObject({ name: 'Gion Karyo', dish: 'Kaiseki', notes: 'Great' });
  });

  it('keeps an activity own notes apart from its description on raw', () => {
    const activity = {
      id: 1,
      tripId: 10,
      name: 'Walk',
      description: 'Along the river',
      notes: null,
      allDay: false,
      startTime: '2026-10-14T09:00:00.000Z',
      timezone: 'UTC',
      category: null,
      cost: null,
      currency: null,
      bookingReference: null,
      locationId: null,
    } as unknown as Activity;
    const [block] = buildDayChronicle({ ...base, activities: [activity], dayKey: '2026-10-14' });
    expect(block.notes).toBe('Along the river');
    expect(block.raw?.notes).toBeNull();
  });
});

describe('buildDayChronicle meal placement', () => {
  const meal = (overrides: Partial<FoodLogEntry>): FoodLogEntry => ({
    id: 1,
    tripId: 10,
    activityId: null,
    locationId: null,
    restaurantName: 'Ramen Ya',
    dish: 'Tonkotsu',
    rating: 4,
    notes: null,
    orderAgain: false,
    date: null,
    photos: [],
    createdAt: '2026-11-29T08:00:00.000Z',
    updatedAt: '2026-11-29T08:00:00.000Z',
    ...overrides,
  });

  const activity = {
    id: 9,
    tripId: 10,
    name: 'Dinner',
    startTime: '2026-10-14T20:00:00.000Z',
    timezone: 'Asia/Tokyo',
  } as Activity;

  const run = (foodLogs: FoodLogEntry[], dayKey: string, activities: Activity[] = []) =>
    buildDayChronicle({
      activities,
      transportation: [],
      lodging: [],
      locations: [],
      locationLinks: [],
      journalEntries: [],
      foodLogs,
      expenses: [],
      dayKey,
      resolveTimezone: resolveUtc,
    }).filter((b) => b.entityType === 'food');

  it('places a meal on its own date, not on the day it was logged', () => {
    const entry = meal({ date: '2026-10-14T00:00:00.000Z' });
    expect(run([entry], '2026-10-14')).toHaveLength(1);
    expect(run([entry], '2026-11-29')).toHaveLength(0);
  });

  it('lets the entry date win over a linked activity on another day', () => {
    const entry = meal({ date: '2026-10-16', activityId: 9 });
    expect(run([entry], '2026-10-16', [activity])).toHaveLength(1);
    expect(run([entry], '2026-10-15', [activity])).toHaveLength(0);
  });

  it('uses the linked activity day, measured in its own timezone, when the meal has no date', () => {
    // 20:00 UTC is already the 15th in Tokyo.
    const entry = meal({ activityId: 9 });
    expect(run([entry], '2026-10-15', [activity])).toHaveLength(1);
    expect(run([entry], '2026-10-14', [activity])).toHaveLength(0);
    expect(run([entry], '2026-10-15', [activity])[0].time).toBe(activity.startTime);
  });

  it('drops the activity clock time when the meal date puts it on a different day', () => {
    const entry = meal({ date: '2026-10-16', activityId: 9 });
    const [block] = run([entry], '2026-10-16', [activity]);
    expect(block.time).toBeNull();
    expect(block.allDay).toBe(true);
  });

  it('has no day when there is no date and no linked activity, whatever day it was logged', () => {
    const entry = meal({});
    expect(run([entry], '2026-11-29')).toHaveLength(0);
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

describe('buildDayChronicle places', () => {
  const lisbon = { id: 5, name: 'Time Out Market', city: 'Lisbon' } as Location;
  const porto = { id: 6, name: 'Sao Bento', city: 'Porto' } as Location;
  const input = {
    activities: [] as Activity[],
    transportation: [] as Transportation[],
    lodging: [] as Lodging[],
    locations: [lisbon, porto],
    locationLinks: [],
    journalEntries: [] as JournalEntry[],
    foodLogs: [] as FoodLogEntry[],
    expenses: [] as TripExpense[],
    dayKey: '2026-10-14',
    resolveTimezone: resolveUtc,
  };

  it('gives each block the name and city of its place, and keeps the stored id on raw', () => {
    const blocks = buildDayChronicle({
      ...input,
      activities: [
        {
          id: 1,
          tripId: 10,
          locationId: 5,
          name: 'Lunch',
          startTime: '2026-10-14T12:00:00.000Z',
          timezone: 'UTC',
          allDay: false,
        } as Activity,
      ],
      journalEntries: [
        { id: 2, tripId: 10, locationId: 6, title: 'Arrival', content: 'Rain', date: '2026-10-14' } as JournalEntry,
      ],
    });
    const lunch = blocks.find((b) => b.entityType === 'activity')!;
    expect(lunch.place).toEqual({ id: 5, name: 'Time Out Market', city: 'Lisbon' });
    expect(lunch.raw?.locationId).toBe(5);
    const note = blocks.find((b) => b.entityType === 'journal')!;
    expect(note.place).toEqual({ id: 6, name: 'Sao Bento', city: 'Porto' });
  });

  it('shows where a journey starts and ends', () => {
    const [leg] = buildDayChronicle({
      ...input,
      transportation: [
        {
          id: 3,
          tripId: 10,
          type: 'train',
          fromLocationId: 5,
          toLocationId: 6,
          fromLocationName: null,
          toLocationName: null,
          departureTime: '2026-10-14T09:00:00.000Z',
          startTimezone: 'UTC',
        } as Transportation,
      ],
    });
    expect(leg.place?.city).toBe('Lisbon');
    expect(leg.endPlace?.city).toBe('Porto');
    expect(leg.raw).toMatchObject({ locationId: 5, endLocationId: 6 });
  });

  it('has no place for an item without one, or whose place is gone', () => {
    const [meal] = buildDayChronicle({
      ...input,
      foodLogs: [
        {
          id: 4,
          tripId: 10,
          activityId: null,
          locationId: 99,
          restaurantName: 'Gone',
          dish: 'Soup',
          rating: 3,
          date: '2026-10-14',
          photos: [],
          createdAt: '2026-10-14T00:00:00.000Z',
        } as unknown as FoodLogEntry,
      ],
    });
    expect(meal.place).toBeNull();
  });

  it('finds the stream block an item opens', () => {
    expect(chronicleBlockKey('activity', 4)).toBe('activity-4');
    expect(chronicleBlockKey('lodging', 4)).toBe('lodging-4-check-in');
    expect(chronicleBlockKey('transportation', 4)).toBe('transportation-4');
    expect(chronicleBlockKey('food', 4)).toBe('food-4');
    expect(chronicleBlockKey('journal', 4)).toBe('journal-4');
    expect(chronicleBlockKey('custom', 4)).toBe('custom-4');
  });
});

describe('custom items in the Chronicle', () => {
  const custom = (overrides: Partial<CustomItem> = {}): CustomItem =>
    ({
      id: 8,
      tripId: 10,
      typeId: 2,
      name: 'Tea ceremony',
      notes: 'Bring cash',
      allDay: false,
      startTime: '2026-10-14T05:00:00.000Z',
      endTime: '2026-10-14T06:30:00.000Z',
      timezone: 'Asia/Tokyo',
      locationId: null,
      cost: 40,
      currency: 'JPY',
      url: 'https://example.com/tea',
      confirmationNumber: 'TEA-1',
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      type: { id: 2, name: 'Experience', icon: null, color: null },
      ...overrides,
    }) as CustomItem;

  const input = {
    activities: [] as Activity[],
    transportation: [] as Transportation[],
    lodging: [] as Lodging[],
    locations: [] as Location[],
    locationLinks: [],
    journalEntries: [] as JournalEntry[],
    foodLogs: [] as FoodLogEntry[],
    expenses: [] as TripExpense[],
    resolveTimezone: resolveUtc,
  };

  it('puts a timed custom item on its own day, measured in its own zone', () => {
    // 20:00Z on the 14th is already 05:00 on the 15th in Tokyo.
    const late = custom({ startTime: '2026-10-14T20:00:00.000Z' });
    expect(buildDayChronicle({ ...input, customItems: [late], dayKey: '2026-10-14' })).toHaveLength(0);
    const [block] = buildDayChronicle({ ...input, customItems: [late], dayKey: '2026-10-15' });
    expect(block).toMatchObject({
      key: 'custom-8',
      entityType: 'custom',
      lens: 'activity',
      timezone: 'Asia/Tokyo',
      cost: 40,
      currency: 'JPY',
      confirmationNumber: 'TEA-1',
      subtitle: 'Experience',
    });
    expect(block.raw).toMatchObject({
      customTypeId: 2,
      bookingUrl: 'https://example.com/tea',
      endTime: late.endTime,
    });
  });

  it('shows an all-day custom item without a time', () => {
    const [block] = buildDayChronicle({
      ...input,
      customItems: [custom({ allDay: true })],
      dayKey: '2026-10-14',
    });
    expect(block.time).toBeNull();
    expect(block.allDay).toBe(true);
  });

  it('counts the item cost once: its linked expense is not a second block', () => {
    const linked = {
      id: 50,
      customItemId: 8,
      description: 'Tea ceremony',
      amount: 40,
      currency: 'JPY',
      category: 'other',
      date: '2026-10-14',
    } as TripExpense;
    const blocks = buildDayChronicle({
      ...input,
      customItems: [custom()],
      expenses: [linked],
      dayKey: '2026-10-14',
    });
    expect(blocks.map((b) => b.key)).toEqual(['custom-8']);
  });

  it('keeps a custom-linked expense in the day while the items have not loaded', () => {
    const linked = {
      id: 50,
      customItemId: 8,
      description: 'Tea ceremony',
      amount: 40,
      currency: 'JPY',
      category: 'other',
      date: '2026-10-14',
    } as TripExpense;
    const blocks = buildDayChronicle({ ...input, expenses: [linked], dayKey: '2026-10-14' });
    expect(blocks.map((b) => b.key)).toEqual(['expense-50']);
  });

  it('puts custom items in the activities lens and the money lens when they cost something', () => {
    const blocks = buildDayChronicle({ ...input, customItems: [custom()], dayKey: '2026-10-14' });
    expect(filterChronicleBlocks(blocks, 'activity')).toHaveLength(1);
    expect(filterChronicleBlocks(blocks, 'money')).toHaveLength(1);
  });
});

describe('buildUnscheduledChronicle', () => {
  const input = {
    activities: [
      { id: 1, tripId: 10, name: 'Hike', startTime: null, allDay: false, timezone: null } as Activity,
      {
        id: 2,
        tripId: 10,
        name: 'Dated',
        startTime: '2026-10-14T07:00:00.000Z',
        allDay: false,
        timezone: 'UTC',
      } as Activity,
    ],
    transportation: [
      {
        id: 3,
        tripId: 10,
        type: 'train',
        fromLocationName: 'A',
        toLocationName: 'B',
        departureTime: null,
        startTimezone: null,
      } as Transportation,
    ],
    customItems: [
      { id: 6, tripId: 10, name: 'Spa', startTime: null, allDay: false, timezone: null, typeId: null } as CustomItem,
    ],
    locations: [] as Location[],
    locationLinks: [],
    resolveTimezone: resolveUtc,
  };

  it('lists items with no day: activities, transport and custom items, never stays', () => {
    const blocks = buildUnscheduledChronicle(input);
    expect(blocks.map((b) => b.key)).toEqual([
      'activity-1',
      'transportation-3',
      'custom-6',
    ]);
    expect(blocks.every((b) => b.unscheduled && b.time === null && b.allDay)).toBe(true);
  });

  it('keeps the stored values the Inspector edits, so a block can be opened as is', () => {
    const [activity] = buildUnscheduledChronicle(input);
    expect(activity.raw).toMatchObject({ name: 'Hike', start: null, timezone: null });
  });
});

describe('buildUnscheduledChronicle: meals, journal entries and expenses with no day', () => {
  const entry = (overrides: Partial<JournalEntry>) =>
    ({
      id: 20,
      tripId: 10,
      date: null,
      title: 'The whole trip',
      content: 'Looking back.',
      entryType: 'trip',
      locationId: null,
      ...overrides,
    }) as JournalEntry;
  const food = (overrides: Partial<FoodLogEntry>) =>
    ({
      id: 21,
      tripId: 10,
      activityId: null,
      locationId: null,
      restaurantName: 'Ramen Ya',
      dish: 'Tonkotsu',
      rating: 4,
      notes: null,
      orderAgain: false,
      date: null,
      photos: [],
      createdAt: '2026-11-29T08:00:00.000Z',
      updatedAt: '2026-11-29T08:00:00.000Z',
      ...overrides,
    }) as FoodLogEntry;
  const expense = (overrides: Partial<TripExpense>) =>
    ({
      id: 22,
      tripId: 10,
      description: 'Souvenirs',
      category: 'shopping',
      amount: 30,
      currency: 'USD',
      date: null,
      notes: null,
      activityId: null,
      transportationId: null,
      lodgingId: null,
      customItemId: null,
      linkedEntity: null,
      ...overrides,
    }) as TripExpense;
  const base = {
    activities: [] as Activity[],
    transportation: [] as Transportation[],
    locations: [] as Location[],
    locationLinks: [],
    resolveTimezone: resolveUtc,
  };

  it('lists an undated meal, a trip-level journal entry and an undated expense', () => {
    const blocks = buildUnscheduledChronicle({
      ...base,
      foodLogs: [food({})],
      journalEntries: [entry({})],
      expenses: [expense({})],
    });
    expect(blocks.map((b) => b.key)).toEqual(['food-21', 'journal-20', 'expense-22']);
    expect(blocks.every((b) => b.unscheduled && b.raw?.dateOnly === null)).toBe(true);
    expect(blocks[1].subtitle).toBe('Whole trip');
  });

  it('leaves out anything that has a day', () => {
    const dated = '2026-10-14T00:00:00.000Z';
    const blocks = buildUnscheduledChronicle({
      ...base,
      foodLogs: [food({ date: dated })],
      journalEntries: [entry({ date: dated })],
      expenses: [expense({ date: dated })],
    });
    expect(blocks).toEqual([]);
  });

  it('keeps a meal that follows a dated activity in the stream, not the tray', () => {
    const activity = { id: 9, tripId: 10, name: 'Dinner', startTime: '2026-10-14T20:00:00.000Z' } as Activity;
    const blocks = buildUnscheduledChronicle({
      ...base,
      activities: [activity],
      foodLogs: [food({ activityId: 9 })],
    });
    expect(blocks).toEqual([]);
  });

  it('leaves out a booking-linked expense, which its booking already carries', () => {
    const blocks = buildUnscheduledChronicle({ ...base, expenses: [expense({ activityId: 4 })] });
    expect(blocks).toEqual([]);
  });

  it('never puts an undated journal entry or expense in a day stream', () => {
    const stream = buildDayChronicle({
      ...base,
      lodging: [],
      journalEntries: [entry({})],
      foodLogs: [],
      expenses: [expense({})],
      dayKey: '2026-10-14',
    });
    expect(stream).toEqual([]);
  });
});

describe('places hidden from trip maps', () => {
  const place = (id: number, extra: Partial<Location> = {}) =>
    ({
      id,
      tripId: 10,
      name: `Place ${id}`,
      latitude: 35 + id,
      longitude: 135 + id,
      excludeFromMap: false,
      ...extra,
    }) as unknown as Location;

  const activity = (id: number, locationId: number | null) =>
    ({
      id,
      tripId: 10,
      locationId,
      name: `Activity ${id}`,
      allDay: false,
      startTime: `2026-10-14T0${id}:00:00.000Z`,
      endTime: null,
      timezone: 'UTC',
    }) as unknown as Activity;

  const build = (
    activities: Activity[],
    locations: Location[],
    locationLinks: { sourceType: string; sourceId: number; targetId: number }[] = [],
    transportation: Transportation[] = []
  ) =>
    buildDayChronicle({
      activities,
      transportation,
      lodging: [],
      locations,
      locationLinks,
      journalEntries: [],
      foodLogs: [],
      expenses: [],
      dayKey: '2026-10-14',
      resolveTimezone: resolveUtc,
    });

  it('marks a pin whose place is hidden, and leaves a visible one unmarked', () => {
    const blocks = build(
      [activity(1, 1), activity(2, 2)],
      [place(1, { excludeFromMap: true }), place(2)]
    );
    expect(blocks[0].pointHidden).toBe(true);
    expect(blocks[0].point).not.toBeNull();
    expect(blocks[1].pointHidden).toBeUndefined();
  });

  it('marks a pin reached through an entity link to a hidden place', () => {
    const blocks = build(
      [activity(1, null)],
      [place(7, { excludeFromMap: true })],
      [{ sourceType: 'ACTIVITY', sourceId: 1, targetId: 7 }]
    );
    expect(blocks[0].point).not.toBeNull();
    expect(blocks[0].pointHidden).toBe(true);
  });

  it('does not mark an item whose own visible place wins over a hidden linked one', () => {
    const blocks = build(
      [activity(1, 2)],
      [place(2), place(7, { excludeFromMap: true })],
      [{ sourceType: 'ACTIVITY', sourceId: 1, targetId: 7 }]
    );
    expect(blocks[0].pointHidden).toBeUndefined();
  });

  it('marks the start and the end of a transport leg separately', () => {
    const leg = {
      id: 5,
      tripId: 10,
      type: 'train',
      fromLocationId: 1,
      toLocationId: 2,
      fromLocationName: null,
      toLocationName: null,
      departureTime: '2026-10-14T09:00:00.000Z',
      arrivalTime: null,
      startTimezone: 'UTC',
      endTimezone: 'UTC',
    } as unknown as Transportation;
    const [block] = build([], [place(1), place(2, { excludeFromMap: true })], [], [leg]);
    expect(block.pointHidden).toBeUndefined();
    expect(block.endPointHidden).toBe(true);
  });
});
