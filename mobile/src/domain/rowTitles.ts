/**
 * Row titles and day labels, worded the way the web app words them
 * (`frontend/src/utils/dayChronicle.ts`, `frontend/src/utils/tripDayNumber.ts`).
 * Pure, so the wording is tested in Node.
 */
import type { TripDto } from '@travel-life/shared';
import { addDaysToDayKey, dateOnlyKey } from '@travel-life/shared';

/** What a journal entry with no title of its own is called. */
export const UNTITLED_JOURNAL_ENTRY = 'Untitled entry';

export type StayRole = 'check-in' | 'check-out' | 'staying';

/** "Check in: Hotel Alfama", "Check out: Hotel Alfama" or "Staying at Hotel Alfama". */
export function stayRowTitle(role: StayRole, name: string): string {
  if (role === 'check-in') return `Check in: ${name}`;
  if (role === 'check-out') return `Check out: ${name}`;
  return `Staying at ${name}`;
}

/** "Lisbon to Porto", or the kind ("Flight") when either end has no name. */
export function transportRowTitle(
  from: string | null | undefined,
  to: string | null | undefined,
  kind: string
): string {
  return from && to ? `${from} to ${to}` : kind;
}

/** The carrier and the number ("TAP 1234"), or null when neither is set. */
export function transportCarrierLine(
  company: string | null | undefined,
  number: string | null | undefined
): string | null {
  return [company, number].filter(Boolean).join(' ') || null;
}

/** "Day 4", "Before the trip" or "After the trip"; null when there is no range to measure against. */
export function tripDayLabel(
  trip: Pick<TripDto, 'startDate' | 'endDate'>,
  dayKey: string,
  listedDays: readonly string[] = []
): string | null {
  const start = dateOnlyKey(trip.startDate);
  const end = dateOnlyKey(trip.endDate);
  const range: string[] = [];
  if (start && end && start <= end) {
    // Bounded: a trip with corrupt dates must not spin forever.
    for (let key = start, guard = 0; key <= end && guard < 1000; key = addDaysToDayKey(key, 1), guard++) {
      range.push(key);
    }
  }
  // Days count from the trip's start date. With no usable dates, from the first listed day.
  const source = range.length > 0 ? range : [...new Set(listedDays)].sort();
  const index = source.indexOf(dayKey);
  if (index >= 0) return `Day ${index + 1}`;
  if (range.length === 0) return null;
  return dayKey < range[0] ? 'Before the trip' : 'After the trip';
}
