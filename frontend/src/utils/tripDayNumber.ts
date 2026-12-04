import { tripDayKeys } from './dayAgenda';
import { formatDateOnly } from './timezone';

/** Where a calendar day sits against the trip's own date range. */
export type TripDayPosition = 'in-trip' | 'before' | 'after';

export interface TripDayInfo {
  /** YYYY-MM-DD. */
  day: string;
  position: TripDayPosition;
  /** 1-based day of the trip, or null for a day before or after it. */
  number: number | null;
  /** How many days the trip has, or null when the day sits outside it. */
  total: number | null;
}

/**
 * A lookup over one trip's dates. Days are numbered from the trip's start date, so the dashboard, the
 * header and the Chronicle agree: a flight the evening before the trip adds a "Before the trip" day
 * and leaves Day 1 where it was.
 *
 * With no usable start date there is no range to measure against, so a day is numbered by its place
 * in `listedDays` (the days the caller shows).
 */
export function createTripDayResolver(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  listedDays: readonly string[]
): (day: string) => TripDayInfo {
  const range = tripDayKeys(startDate, endDate);
  const source = range.length > 0 ? range : listedDays;
  const indexByDay = new Map<string, number>();
  source.forEach((d, i) => {
    if (!indexByDay.has(d)) indexByDay.set(d, i);
  });
  return (day) => {
    const index = indexByDay.get(day);
    if (index !== undefined) return { day, position: 'in-trip', number: index + 1, total: source.length };
    if (range.length === 0) return { day, position: 'in-trip', number: null, total: null };
    return { day, position: day < range[0] ? 'before' : 'after', number: null, total: null };
  };
}

/** One-off version of {@link createTripDayResolver}. */
export function getTripDayInfo(
  day: string,
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  listedDays: readonly string[] = []
): TripDayInfo {
  return createTripDayResolver(startDate, endDate, listedDays)(day);
}

/** "Day 4", "Before the trip" or "After the trip". Falls back to the date when the day has no number. */
export function tripDayLabel(info: TripDayInfo): string {
  if (info.number != null) return `Day ${info.number}`;
  if (info.position === 'before') return 'Before the trip';
  if (info.position === 'after') return 'After the trip';
  return formatDateOnly(info.day) ?? info.day;
}

/** "Day 4 of 8", "Before the trip" or "After the trip". */
export function tripDayCountLabel(info: TripDayInfo): string {
  if (info.number != null && info.total != null) return `Day ${info.number} of ${info.total}`;
  return tripDayLabel(info);
}

/** A short label for buttons and toasts: "Day 4", or the date for a day outside the trip. */
export function tripDayShortLabel(info: TripDayInfo): string {
  if (info.number != null) return `Day ${info.number}`;
  return formatDateOnly(info.day, { month: 'short', day: 'numeric' }) ?? info.day;
}

/** The Add button's text: "Add to Day 4", or "Add to Dec 3" for a day outside the trip. */
export function tripDayAddLabel(info: TripDayInfo): string {
  return `Add to ${tripDayShortLabel(info)}`;
}
