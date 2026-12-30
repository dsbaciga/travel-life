import type {
  PublicTrip,
  PublicActivity,
  PublicTransportation,
  PublicLodging,
  PublicLocation,
  PublicCustomItem,
  PublicMeal,
} from '../../services/share.service';
import {
  dayKeyInTimezone,
  formatDateOnly,
  resolveTimezone,
} from '../../utils/timezone';
import type { IconName } from '../ui/Icon';

// ---------------------------------------------------------------------------
// Date helpers.
//
// Times are shown in the zone the event actually happens in — its own, else
// the trip's — so a 7pm dinner in Tokyo reads as 7pm to every viewer. Only
// when nothing on the trip names a zone does this fall back to the viewer's
// own, which for a signed-out visitor is their browser's.
// ---------------------------------------------------------------------------

export const formatDayLabel = (dateStr: string | null): string | null =>
  formatDateOnly(dateStr, {
    weekday: 'short',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

export const formatTime = (
  iso: string | null,
  timezone: string | null | undefined
): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: resolveTimezone(timezone),
  });
};

// ---------------------------------------------------------------------------
// Day-by-day itinerary model
// ---------------------------------------------------------------------------

export type ItineraryEvent = { timezone: string | null } & (
  | { kind: 'activity'; time: string | null; activity: PublicActivity }
  | { kind: 'transportation'; time: string | null; transport: PublicTransportation }
  | { kind: 'lodging-checkin'; time: string | null; lodging: PublicLodging }
  | { kind: 'lodging-checkout'; time: string | null; lodging: PublicLodging }
  | { kind: 'lodging-staying'; time: null; lodging: PublicLodging }
  | { kind: 'custom'; time: string | null; item: PublicCustomItem }
  | { kind: 'meal'; time: string | null; meal: PublicMeal }
);

export interface ItineraryDay {
  key: string;
  label: string;
  events: ItineraryEvent[];
}

/** The bucket for items with no day yet, named as in the app. */
export const UNSCHEDULED_KEY = 'no-day-yet';

/** The calendar day after a YYYY-MM-DD key. Calendar dates are walked in UTC on purpose. */
export function nextDay(key: string): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

export function buildItinerary(trip: PublicTrip): ItineraryDay[] {
  const byDay = new Map<string, ItineraryEvent[]>();

  const push = (dayKey: string | null, event: ItineraryEvent) => {
    const key = dayKey ?? UNSCHEDULED_KEY;
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  };

  for (const activity of trip.activities) {
    const timezone = resolveTimezone(activity.timezone, trip.timezone);
    push(dayKeyInTimezone(activity.startTime, timezone), {
      kind: 'activity',
      time: activity.startTime,
      activity,
      timezone,
    });
  }
  for (const transport of trip.transportation) {
    const timezone = resolveTimezone(transport.startTimezone, trip.timezone);
    push(dayKeyInTimezone(transport.scheduledStart, timezone), {
      kind: 'transportation',
      time: transport.scheduledStart,
      transport,
      timezone,
    });
  }
  for (const lodging of trip.lodging) {
    const timezone = resolveTimezone(lodging.timezone, trip.timezone);
    push(dayKeyInTimezone(lodging.checkInDate, timezone), {
      kind: 'lodging-checkin',
      time: lodging.checkInDate,
      lodging,
      timezone,
    });
    const checkOutDay = dayKeyInTimezone(lodging.checkOutDate, timezone);
    push(checkOutDay, {
      kind: 'lodging-checkout',
      time: lodging.checkOutDate,
      lodging,
      timezone,
    });
    // The days between check-in and check-out, as the app lists them.
    const checkInDay = dayKeyInTimezone(lodging.checkInDate, timezone);
    if (checkInDay && checkOutDay) {
      for (let day = nextDay(checkInDay); day < checkOutDay; day = nextDay(day)) {
        push(day, { kind: 'lodging-staying', time: null, lodging, timezone });
      }
    }
  }

  for (const item of trip.customItems ?? []) {
    const timezone = resolveTimezone(item.timezone, trip.timezone);
    push(dayKeyInTimezone(item.startTime, timezone), {
      kind: 'custom',
      time: item.startTime,
      item,
      timezone,
    });
  }

  // A meal sits on its own day, else on the day of the activity it is linked to. The activity's
  // clock time only applies when the meal is on that activity's day, as in the Chronicle.
  const activityById = new Map(trip.activities.map((activity) => [activity.id, activity]));
  for (const meal of trip.meals ?? []) {
    const linked = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    const timezone = resolveTimezone(linked?.timezone, trip.timezone);
    const linkedDay = linked ? dayKeyInTimezone(linked.startTime, timezone) : null;
    const day = meal.date ?? linkedDay;
    push(day, {
      kind: 'meal',
      time: linked && linkedDay === day ? linked.startTime : null,
      meal,
      timezone,
    });
  }

  const sortedKeys = [...byDay.keys()].sort((a, b) => {
    if (a === UNSCHEDULED_KEY) return 1;
    if (b === UNSCHEDULED_KEY) return -1;
    return a.localeCompare(b);
  });

  return sortedKeys.map((key) => {
    const events = (byDay.get(key) ?? []).sort((a, b) => {
      if (a.time === b.time) return 0;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time.localeCompare(b.time);
    });
    return {
      key,
      label: key === UNSCHEDULED_KEY ? 'No day yet' : (formatDayLabel(key) ?? key),
      events,
    };
  });
}

export const EVENT_ICONS: Record<ItineraryEvent['kind'], IconName> = {
  activity: 'activity',
  transportation: 'transportation',
  'lodging-checkin': 'checkIn',
  'lodging-checkout': 'checkOut',
  'lodging-staying': 'lodging',
  custom: 'custom',
  meal: 'foodLog',
};

/** "Carbonara at Da Enzo", or just the restaurant when no dish was logged (as in the Chronicle). */
export const mealTitle = (meal: PublicMeal): string =>
  meal.dish ? `${meal.dish} at ${meal.restaurantName}` : meal.restaurantName;

// ---------------------------------------------------------------------------
// Places by city
// ---------------------------------------------------------------------------

export interface CityGroup {
  key: string;
  /** Null for places with no known city. Always last. */
  city: string | null;
  countryCode: string | null;
  places: PublicLocation[];
}

/**
 * The places grouped by city, cities in the order the trip reached them (earliest dated item,
 * undated last, then by name), as the app's by-city view orders them. Returns null when no place
 * has a city, so the page shows the flat list instead (an older payload, or nothing geocoded).
 */
export function groupPlacesByCity(locations: PublicLocation[]): CityGroup[] | null {
  if (!locations.some((location) => location.city)) return null;

  const groups = new Map<string, CityGroup & { first: number }>();
  const ms = (value: string | null | undefined) => {
    const time = value ? Date.parse(value) : NaN;
    return Number.isNaN(time) ? Infinity : time;
  };

  for (const location of locations) {
    const city = location.city?.trim() || null;
    const countryCode = city ? (location.countryCode ?? null) : null;
    const key = city ? `${countryCode ?? ''}|${city.toLowerCase()}` : '|';
    let group = groups.get(key);
    if (!group) {
      group = { key, city, countryCode, places: [], first: Infinity };
      groups.set(key, group);
    }
    group.places.push(location);
    group.first = Math.min(group.first, ms(location.firstDate));
  }

  const ordered = [...groups.values()];
  for (const group of ordered) {
    group.places.sort((a, b) => {
      const byDate = ms(a.firstDate) - ms(b.firstDate);
      return byDate !== 0 && !Number.isNaN(byDate) ? byDate : a.name.localeCompare(b.name);
    });
  }
  ordered.sort((a, b) => {
    if ((a.city === null) !== (b.city === null)) return a.city === null ? 1 : -1;
    if (a.first !== b.first) {
      if (a.first === Infinity) return 1;
      if (b.first === Infinity) return -1;
      return a.first - b.first;
    }
    return (a.city ?? '').localeCompare(b.city ?? '');
  });
  return ordered;
}
