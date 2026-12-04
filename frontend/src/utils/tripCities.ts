import type {
  TripCityActivity,
  TripCityFoodLogEntry,
  TripCityGroup,
  TripCityJournalEntry,
  TripCityLodging,
  TripCityCustomItem,
  TripCityPlace,
  TripCityTransportation,
} from '../types/tripCities';
import { formatDateOnly } from './timezone';
import type { TabId } from '../components/trip-detail/tripDetailTabs';

/** The kinds of item a place can hold in the Places view. */
export type CityItemType = 'activity' | 'lodging' | 'custom' | 'food' | 'journal' | 'transportation';

/** Which item a click in the Places view points at. */
export interface CityItemRef {
  type: CityItemType;
  id: number;
}

export interface CityItemRow extends CityItemRef {
  key: string;
  title: string;
  /** A short second line (category, role, rating), or null. */
  detail: string | null;
  /** When it happens, already formatted in the item's timezone, or null for an undated item. */
  when: string | null;
  /** The instant or day (ISO / YYYY-MM-DD) the row sorts on; undated rows sort last. */
  sortKey: string | null;
  /** The calendar day (YYYY-MM-DD) the item falls on, for jumping to that day. */
  dayKey: string | null;
}

export interface CityItemGroup {
  type: CityItemType;
  label: string;
  rows: CityItemRow[];
}

/** The trip tab whose form edits an item of each type (opened with `?edit=<id>`). */
export const CITY_ITEM_TABS: Record<CityItemType, TabId> = {
  activity: 'activities',
  lodging: 'lodging',
  transportation: 'transportation',
  food: 'food-log',
  journal: 'journal',
  custom: 'custom',
};

/** Heading of the group of places with no known city. */
export const OTHER_CITY_LABEL = 'Other places';

export const ITEM_TYPE_LABELS: Record<CityItemType, string> = {
  activity: 'Activities',
  lodging: 'Stays',
  transportation: 'Transport',
  food: 'Meals',
  journal: 'Journal',
  custom: 'Custom items',
};

const GROUP_ORDER: CityItemType[] = ['lodging', 'activity', 'food', 'transportation', 'custom', 'journal'];

type ResolveTz = (...candidates: Array<string | null | undefined>) => string;

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/[_-]+/g, ' ');
}

/** "Jul 14" in `timeZone`; the day an instant falls on there. */
function formatDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone }).format(new Date(iso));
}

function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(iso));
}

/** The YYYY-MM-DD an instant falls on in `timeZone` (never the UTC day by accident). */
function dayKeyOf(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(new Date(iso));
}

function dateOnly(value: string | null): string | null {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function activityRow(activity: TripCityActivity, tripTimezone: string | null | undefined, resolveTz: ResolveTz): CityItemRow {
  const tz = resolveTz(activity.timezone, tripTimezone);
  const start = activity.startTime;
  return {
    type: 'activity',
    id: activity.id,
    key: `activity-${activity.id}`,
    title: activity.name,
    detail: activity.category,
    when: start
      ? activity.allDay
        ? formatDay(start, tz)
        : `${formatDay(start, tz)}, ${formatTime(start, tz)}`
      : null,
    sortKey: start,
    dayKey: start ? dayKeyOf(start, tz) : null,
  };
}

function lodgingRow(stay: TripCityLodging, tripTimezone: string | null | undefined, resolveTz: ResolveTz): CityItemRow {
  const tz = resolveTz(stay.timezone, tripTimezone);
  const checkIn = stay.checkInDate ? formatDay(stay.checkInDate, tz) : null;
  const checkOut = stay.checkOutDate ? formatDay(stay.checkOutDate, tz) : null;
  return {
    type: 'lodging',
    id: stay.id,
    key: `lodging-${stay.id}`,
    title: stay.name,
    detail: titleCase(stay.type),
    when: checkIn && checkOut ? `${checkIn} to ${checkOut}` : (checkIn ?? checkOut),
    sortKey: stay.checkInDate ?? stay.checkOutDate,
    dayKey: stay.checkInDate ? dayKeyOf(stay.checkInDate, tz) : null,
  };
}

function customRow(item: TripCityCustomItem, tripTimezone: string | null | undefined, resolveTz: ResolveTz): CityItemRow {
  const tz = resolveTz(item.timezone, tripTimezone);
  const start = item.startTime;
  return {
    type: 'custom',
    id: item.id,
    key: `custom-${item.id}`,
    title: item.name,
    detail: null,
    when: start
      ? item.allDay
        ? formatDay(start, tz)
        : `${formatDay(start, tz)}, ${formatTime(start, tz)}`
      : null,
    sortKey: start,
    dayKey: start ? dayKeyOf(start, tz) : null,
  };
}

function foodRow(entry: TripCityFoodLogEntry): CityItemRow {
  const day = dateOnly(entry.date);
  return {
    type: 'food',
    id: entry.id,
    key: `food-${entry.id}`,
    title: entry.dish ? `${entry.dish} at ${entry.restaurantName}` : entry.restaurantName,
    detail: entry.rating ? `${entry.rating} of 5` : null,
    when: day ? formatDateOnly(day, { month: 'short', day: 'numeric' }) : null,
    sortKey: day,
    dayKey: day,
  };
}

function journalRow(entry: TripCityJournalEntry): CityItemRow {
  const day = dateOnly(entry.date);
  return {
    type: 'journal',
    id: entry.id,
    key: `journal-${entry.id}`,
    title: entry.title || 'Journal entry',
    detail: entry.mood,
    when: day ? formatDateOnly(day, { month: 'short', day: 'numeric' }) : null,
    sortKey: day,
    dayKey: day,
  };
}

function transportRows(leg: TripCityTransportation, resolveTz: ResolveTz, tripTimezone: string | null | undefined): CityItemRow[] {
  const route =
    leg.startLocationText && leg.endLocationText
      ? `${leg.startLocationText} to ${leg.endLocationText}`
      : (leg.startLocationText ?? leg.endLocationText);
  const title = [titleCase(leg.type), route].filter(Boolean).join(': ');
  // A leg that starts and ends at the same place gets one row per end, so each shows its own time.
  return leg.roles.map((role): CityItemRow => {
    const iso = role === 'start' ? leg.scheduledStart : leg.scheduledEnd;
    const tz = resolveTz(role === 'start' ? leg.startTimezone : leg.endTimezone, tripTimezone);
    const verb = role === 'start' ? 'Departs' : 'Arrives';
    return {
      type: 'transportation',
      id: leg.id,
      key: `transportation-${leg.id}-${role}`,
      title,
      detail: null,
      when: iso ? `${verb} ${formatDay(iso, tz)}, ${formatTime(iso, tz)}` : verb,
      sortKey: iso,
      dayKey: iso ? dayKeyOf(iso, tz) : null,
    };
  });
}

function bySortKey(a: CityItemRow, b: CityItemRow): number {
  if (a.sortKey && b.sortKey) return a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;
  if (a.sortKey) return -1;
  if (b.sortKey) return 1;
  return a.title.localeCompare(b.title);
}

/**
 * A place's items grouped by type (stays, activities, meals, transport, custom, journal), each
 * group in date order with undated items last. Times are shown in the item's own timezone, then
 * the trip's, then the viewer's (pass `useTimezoneResolver()` for `resolveTz`).
 */
export function buildPlaceItemGroups(
  place: TripCityPlace,
  tripTimezone: string | null | undefined,
  resolveTz: ResolveTz
): CityItemGroup[] {
  const byType: Record<CityItemType, CityItemRow[]> = {
    activity: place.activities.map((a) => activityRow(a, tripTimezone, resolveTz)),
    lodging: place.lodgings.map((l) => lodgingRow(l, tripTimezone, resolveTz)),
    custom: place.customItems.map((c) => customRow(c, tripTimezone, resolveTz)),
    food: place.foodLogEntries.map(foodRow),
    journal: place.journalEntries.map(journalRow),
    transportation: place.transportation.flatMap((t) => transportRows(t, resolveTz, tripTimezone)),
  };
  return GROUP_ORDER.filter((type) => byType[type].length > 0).map((type) => ({
    type,
    label: ITEM_TYPE_LABELS[type],
    rows: byType[type].sort(bySortKey),
  }));
}

/** The places of a city that have items, then the saved ones (the server already orders them). */
export function splitPlaces(group: TripCityGroup): { used: TripCityPlace[]; saved: TripCityPlace[] } {
  return {
    used: group.places.filter((p) => !p.saved),
    saved: group.places.filter((p) => p.saved),
  };
}

/** "Lisbon", or the heading for the group with no city. */
export function cityHeading(group: Pick<TripCityGroup, 'city'>): string {
  return group.city ?? OTHER_CITY_LABEL;
}
