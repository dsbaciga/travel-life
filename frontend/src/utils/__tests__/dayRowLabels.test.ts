import { describe, it, expect } from 'vitest';
import { buildDayAgenda } from '../dayAgenda';
import { buildDayChronicle, buildUnscheduledChronicle } from '../dayChronicle';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { JournalEntry } from '../../types/journalEntry';
import type { FoodLogEntry } from '../../types/foodLog';
import type { TripExpense } from '../../types/expense';
import type { CustomItem } from '../../types/customItem';

const tz = (entityTimezone: string | null | undefined) => entityTimezone || 'Asia/Tokyo';

const DAY = '2026-05-10';

const activity = (over: Partial<Activity>): Activity =>
  ({ id: 1, tripId: 1, name: 'Museum', category: 'Sightseeing', allDay: false, startTime: null, timezone: null, ...over }) as Activity;
const leg = (over: Partial<Transportation>): Transportation =>
  ({ id: 1, tripId: 1, type: 'train', departureTime: null, startTimezone: null, carrier: null, vehicleNumber: null, fromLocationName: null, toLocationName: null, ...over }) as Transportation;
const stay = (over: Partial<Lodging>): Lodging =>
  ({ id: 1, tripId: 1, type: 'hotel', name: 'Hotel Alfama', checkInDate: null, checkOutDate: null, timezone: null, ...over }) as Lodging;
const custom = (over: Partial<CustomItem>): CustomItem =>
  ({ id: 1, tripId: 1, name: 'Tea ceremony', allDay: false, startTime: null, timezone: null, type: { id: 1, name: 'Experience' }, ...over }) as CustomItem;
const meal = (over: Partial<FoodLogEntry>): FoodLogEntry =>
  ({ id: 1, tripId: 1, activityId: null, locationId: null, restaurantName: 'Ramen Ya', dish: 'Tonkotsu', orderAgain: false, date: null, photos: [], ...over }) as FoodLogEntry;
const entry = (over: Partial<JournalEntry>): JournalEntry =>
  ({ id: 1, tripId: 1, title: null, content: 'Notes', date: null, mood: null, weatherNotes: null, ...over }) as JournalEntry;
const expense = (over: Partial<TripExpense>): TripExpense =>
  ({ id: 1, tripId: 1, description: 'Souvenirs', category: 'food', amount: 30, currency: 'JPY', date: null, activityId: null, transportationId: null, lodgingId: null, customItemId: null, linkedEntity: null, ...over }) as TripExpense;

const mixedDay = {
  activities: [
    activity({ id: 1, name: 'Museum', startTime: '2026-05-10T01:00:00Z' }),
    activity({ id: 2, name: 'Festival', startTime: '2026-05-10T00:00:00Z', allDay: true }),
  ],
  transportation: [
    leg({ id: 3, departureTime: '2026-05-10T03:00:00Z', fromLocationName: 'Tokyo', toLocationName: 'Kyoto', carrier: 'JR', vehicleNumber: 'Nozomi 24' }),
  ],
  lodging: [stay({ id: 4, checkInDate: '2026-05-10T06:00:00Z', checkOutDate: '2026-05-12T02:00:00Z' })],
  customItems: [custom({ id: 5, startTime: '2026-05-10T05:00:00Z' })],
  foodLogs: [meal({ id: 6, date: '2026-05-10' })],
  journalEntries: [entry({ id: 7, date: '2026-05-10' })],
  expenses: [expense({ id: 8, date: '2026-05-10' })],
  locations: [],
  locationLinks: [],
  dayKey: DAY,
  resolveTimezone: tz,
};

describe('the dashboard agenda and the Chronicle share one day model', () => {
  it('returns the same items, in the same order, with the same labels and zones', () => {
    const chronicle = buildDayChronicle(mixedDay);
    const agenda = buildDayAgenda(mixedDay);

    // Everything on the day: activity x2, transport, stay, custom item, meal, journal, expense.
    expect(chronicle).toHaveLength(8);
    expect(agenda.map((item) => item.key)).toEqual(chronicle.map((block) => block.key));
    expect(agenda.map((item) => item.title)).toEqual(chronicle.map((block) => block.title));
    expect(agenda.map((item) => item.subtitle)).toEqual(chronicle.map((block) => block.subtitle));
    expect(agenda.map((item) => item.time)).toEqual(chronicle.map((block) => block.time));
    expect(agenda.map((item) => item.timezone)).toEqual(chronicle.map((block) => block.timezone));
  });

  it('includes the meal, the expense and the custom item', () => {
    const types = buildDayAgenda(mixedDay).map((item) => item.type);
    expect(types).toEqual(expect.arrayContaining(['food', 'expense', 'custom', 'journal']));
  });

  it('numbers only the timed stops, so pin numbers match the Chronicle and the map', () => {
    const chronicle = buildDayChronicle(mixedDay);
    const agenda = buildDayAgenda(mixedDay);
    const timed = agenda.filter((item) => item.time);
    expect(timed.map((item) => item.number)).toEqual(timed.map((_, index) => index + 1));
    // A timed stop keeps the Chronicle's own number.
    timed.forEach((item) => {
      expect(item.number).toBe(chronicle.find((block) => block.key === item.key)?.number);
    });
    // Untimed items follow, un-numbered and without a pin.
    const untimed = agenda.filter((item) => !item.time);
    expect(untimed.length).toBeGreaterThan(0);
    expect(untimed.every((item) => item.number === 0 && item.point === null)).toBe(true);
    expect(agenda.slice(0, timed.length)).toEqual(timed);
  });
});

describe('row titles', () => {
  it('words stays "Check in: X", "Check out: X" and "Staying at X"', () => {
    const lodging = [stay({ checkInDate: '2026-05-09T06:00:00Z', checkOutDate: '2026-05-11T02:00:00Z' })];
    const titles = (dayKey: string) => buildDayChronicle({ ...mixedDay, activities: [], transportation: [], customItems: [], foodLogs: [], journalEntries: [], expenses: [], lodging, dayKey }).map((b) => b.title);
    expect(titles('2026-05-09')).toEqual(['Check in: Hotel Alfama']);
    expect(titles('2026-05-10')).toEqual(['Staying at Hotel Alfama']);
    expect(titles('2026-05-11')).toEqual(['Check out: Hotel Alfama']);
  });

  it('words transport "A to B" with the carrier as the subtitle and the endpoints apart', () => {
    const block = buildDayChronicle(mixedDay).find((b) => b.entityType === 'transportation');
    expect(block?.title).toBe('Tokyo to Kyoto');
    expect(block?.subtitle).toBe('JR Nozomi 24');
    expect(block?.fromName).toBe('Tokyo');
    expect(block?.toName).toBe('Kyoto');
  });

  it('calls an untitled journal entry "Untitled entry" and keeps type words out of subtitles', () => {
    const blocks = buildDayChronicle(mixedDay);
    expect(blocks.find((b) => b.entityType === 'journal')?.title).toBe('Untitled entry');
    expect(blocks.find((b) => b.entityType === 'journal')?.subtitle).toBeNull();
    expect(blocks.find((b) => b.entityType === 'expense')?.subtitle).toBe('Food');
    expect(blocks.find((b) => b.entityType === 'food')?.subtitle).toBeNull();
  });
});

describe('No day yet', () => {
  it('lists custom items, meals, expenses and trip-level journal entries with no day', () => {
    const blocks = buildUnscheduledChronicle({
      activities: [activity({ id: 1, name: 'Someday' })],
      transportation: [leg({ id: 2 })],
      customItems: [custom({ id: 3 })],
      foodLogs: [meal({ id: 4 })],
      journalEntries: [entry({ id: 5 })],
      expenses: [expense({ id: 6 })],
      locations: [],
      locationLinks: [],
      resolveTimezone: tz,
    });
    expect(blocks.map((b) => b.key)).toEqual([
      'activity-1',
      'transportation-2',
      'custom-3',
      'food-4',
      'journal-5',
      'expense-6',
    ]);
  });
});
