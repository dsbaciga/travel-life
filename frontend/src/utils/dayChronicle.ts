import type { Activity } from '../types/activity';
import type { Transportation } from '../types/transportation';
import type { Lodging } from '../types/lodging';
import type { Location } from '../types/location';
import type { JournalEntry } from '../types/journalEntry';
import type { FoodLogEntry } from '../types/foodLog';
import type { TripExpense } from '../types/expense';
import {
  createLinkedPointResolver,
  titleCase,
  toPoint,
  type AgendaItem,
  type AgendaPoint,
  type LocationLink,
} from './dayAgenda';
import { dayKeyInTimezone } from './timezone';
import type { TabId } from '../components/trip-detail/tripDetailTabs';

export type ChronicleLens =
  | 'all'
  | 'logistics'
  | 'activity'
  | 'food'
  | 'journal'
  | 'money';

export type ChronicleEntityType =
  | 'activity'
  | 'transportation'
  | 'lodging'
  | 'food'
  | 'journal'
  | 'expense';

/** The place a block is at, as shown on its chip: the place's name and the city it is in. */
export interface ChroniclePlace {
  id: number;
  name: string;
  city: string | null;
}

export interface ChronicleBlock {
  /** Stable unique key across all entity types on a day. */
  key: string;
  /** 1-based position within the day (matches map pin when coordinates exist). */
  number: number;
  entityType: ChronicleEntityType;
  entityId: number;
  lens: Exclude<ChronicleLens, 'all' | 'money'>;
  title: string;
  subtitle: string | null;
  notes: string | null;
  /** ISO instant if timed, or null for all-day / date-only entries. */
  time: string | null;
  timezone: string;
  allDay: boolean;
  cost: number | null;
  currency: string | null;
  rating: number | null;
  photoCount: number;
  confirmationNumber: string | null;
  point: AgendaPoint | null;
  endPoint: AgendaPoint | null;
  /** The item's place (a transport's start), or null. */
  place?: ChroniclePlace | null;
  /** Transport only: the place the journey ends at. */
  endPlace?: ChroniclePlace | null;
  /** Legacy trip tab for fallback editing/deep-linking. */
  legacyTab: TabId;
  /** Lodging only: which part of the stay this block shows. */
  stayRole?: StayRole;
  /**
   * The entity's own stored values, before any display shaping. The Inspector
   * seeds its form from these so saving never writes a display string back.
   */
  raw?: ChronicleRawValues;
}

export type StayRole = 'check-in' | 'staying' | 'check-out';

export interface ChronicleRawValues {
  /** The entity's own name: activity name, stay name, restaurant name, journal title, expense description. Empty when it has none (transport). */
  name: string;
  /** Food only. */
  dish?: string;
  /** The entity's own notes field (journal: its content). */
  notes: string | null;
  cost: number | null;
  currency: string | null;
  /** The editable instant: activity start, departure, or the stay's check-in/check-out for the block's role. Null when the entity has no time. */
  start: string | null;
  /** Journal and expense: the calendar date, YYYY-MM-DD. */
  dateOnly?: string | null;
  /** The stored place id (a transport's start place), or null. */
  locationId?: number | null;
  /** Transport only: the stored end place id. */
  endLocationId?: number | null;
}

export interface DayChronicleInput {
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  locations: Location[];
  locationLinks: LocationLink[];
  journalEntries: JournalEntry[];
  foodLogs: FoodLogEntry[];
  expenses: TripExpense[];
  /** YYYY-MM-DD calendar day to build. */
  dayKey: string;
  resolveTimezone: (entityTimezone: string | null | undefined) => string;
}

/**
 * Extracts a YYYY-MM-DD key from a date-only string ("2026-10-14" or "2026-10-14T00:00:00.000Z").
 */
function dateOnlyKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

/**
 * Builds the unified chronological stream for one calendar day of a trip.
 *
 * Unifies Activities, Transportation, Lodging, Journal Entries, Food Logs, and
 * standalone Expenses (booking-linked expenses are omitted because their parent
 * activity/transport/lodging block already carries the cost).
 */
export function buildDayChronicle({
  activities,
  transportation,
  lodging,
  locations,
  locationLinks,
  journalEntries,
  foodLogs,
  expenses,
  dayKey,
  resolveTimezone,
}: DayChronicleInput): ChronicleBlock[] {
  const locationById = new Map(locations.map((loc) => [loc.id, loc]));

  /** The chip data for a place id: the trip's place list first, then the place embedded in the item. */
  const placeOf = (
    id: number | null | undefined,
    embedded?: { id: number; name: string; city?: string | null } | null
  ): ChroniclePlace | null => {
    if (id == null) return null;
    const known = locationById.get(id) ?? (embedded && embedded.id === id ? embedded : null);
    return known ? { id, name: known.name, city: known.city ?? null } : null;
  };

  const linkedPoint = createLinkedPointResolver(locations, locationLinks);

  type Draft = Omit<ChronicleBlock, 'number'>;
  const drafts: Draft[] = [];

  // 1. Activities
  for (const activity of activities) {
    if (!activity.startTime) continue;
    const timezone = resolveTimezone(activity.timezone);
    if (dayKeyInTimezone(activity.startTime, timezone) !== dayKey) continue;
    drafts.push({
      key: `activity-${activity.id}`,
      entityType: 'activity',
      entityId: activity.id,
      lens: 'activity',
      title: activity.name,
      subtitle: [activity.category, activity.location?.name].filter(Boolean).join(' · ') || null,
      notes: activity.notes || activity.description || null,
      time: activity.allDay ? null : activity.startTime,
      timezone,
      allDay: activity.allDay,
      cost: activity.cost ?? null,
      currency: activity.currency ?? null,
      rating: null,
      photoCount: 0,
      confirmationNumber: activity.bookingReference ?? null,
      point: linkedPoint('ACTIVITY', activity.id, activity.locationId) ?? toPoint(activity.location),
      endPoint: null,
      place: placeOf(activity.locationId, activity.location),
      endPlace: null,
      legacyTab: 'activities',
      raw: {
        name: activity.name,
        notes: activity.notes ?? null,
        cost: activity.cost ?? null,
        currency: activity.currency ?? null,
        start: activity.startTime,
        locationId: activity.locationId ?? null,
      },
    });
  }

  // 2. Transportation
  for (const leg of transportation) {
    if (!leg.departureTime) continue;
    const timezone = resolveTimezone(leg.startTimezone);
    if (dayKeyInTimezone(leg.departureTime, timezone) !== dayKey) continue;
    const from = leg.fromLocation?.name || leg.fromLocationName;
    const to = leg.toLocation?.name || leg.toLocationName;
    const carrier = [leg.carrier, leg.vehicleNumber].filter(Boolean).join(' ');
    drafts.push({
      key: `transportation-${leg.id}`,
      entityType: 'transportation',
      entityId: leg.id,
      lens: 'logistics',
      title: from && to ? `${from} → ${to}` : titleCase(leg.type),
      subtitle: [titleCase(leg.type), carrier].filter(Boolean).join(' · ') || null,
      notes: leg.notes ?? null,
      time: leg.departureTime,
      timezone,
      allDay: false,
      cost: leg.cost ?? null,
      currency: leg.currency ?? null,
      rating: null,
      photoCount: 0,
      confirmationNumber: leg.confirmationNumber ?? null,
      point:
        toPoint(leg.route?.from) ??
        toPoint(leg.fromLocation) ??
        linkedPoint('TRANSPORTATION', leg.id, leg.fromLocationId),
      endPoint:
        toPoint(leg.route?.to) ??
        toPoint(leg.toLocation) ??
        (leg.toLocationId != null ? toPoint(locationById.get(leg.toLocationId)) : null),
      place: placeOf(leg.fromLocationId, leg.fromLocation),
      endPlace: placeOf(leg.toLocationId, leg.toLocation),
      legacyTab: 'transportation',
      raw: {
        name: '',
        notes: leg.notes ?? null,
        cost: leg.cost ?? null,
        currency: leg.currency ?? null,
        start: leg.departureTime,
        locationId: leg.fromLocationId ?? null,
        endLocationId: leg.toLocationId ?? null,
      },
    });
  }

  // 3. Lodging (check-in, check-out, or ongoing stay)
  for (const stay of lodging) {
    const timezone = resolveTimezone(stay.timezone);
    const checkInDay = stay.checkInDate ? dayKeyInTimezone(stay.checkInDate, timezone) : null;
    const checkOutDay = stay.checkOutDate ? dayKeyInTimezone(stay.checkOutDate, timezone) : null;
    if (!checkInDay && !checkOutDay) continue;

    const roles: StayRole[] = [];
    if (checkInDay === dayKey) roles.push('check-in');
    if (checkOutDay === dayKey) roles.push('check-out');
    if (checkInDay && checkOutDay && checkInDay < dayKey && dayKey < checkOutDay) {
      roles.push('staying');
    }

    for (const stayRole of roles) {
      const time =
        stayRole === 'check-in'
          ? stay.checkInDate
          : stayRole === 'check-out'
            ? stay.checkOutDate
            : null;

      const roleLabel =
        stayRole === 'check-in'
          ? 'Check-in'
          : stayRole === 'check-out'
            ? 'Check-out'
            : 'Staying';

      drafts.push({
        key: `lodging-${stay.id}-${stayRole}`,
        entityType: 'lodging',
        entityId: stay.id,
        lens: 'logistics',
        title: `${roleLabel}: ${stay.name}`,
        subtitle: [titleCase(stay.type), stay.address].filter(Boolean).join(' · ') || null,
        notes: stay.notes ?? null,
        time,
        timezone,
        allDay: stayRole === 'staying',
        // The cost is shown once per stay, on check-in, so the money lens does not double count it.
        cost: stayRole === 'check-in' ? (stay.cost ?? null) : null,
        currency: stayRole === 'check-in' ? (stay.currency ?? null) : null,
        rating: null,
        photoCount: 0,
        confirmationNumber: stay.confirmationNumber ?? null,
        point: linkedPoint('LODGING', stay.id, stay.locationId) ?? toPoint(stay.location),
        endPoint: null,
        place: placeOf(stay.locationId, stay.location),
        endPlace: null,
        legacyTab: 'lodging',
        stayRole,
        raw: {
          name: stay.name,
          notes: stay.notes ?? null,
          cost: stay.cost ?? null,
          currency: stay.currency ?? null,
          start: time,
          locationId: stay.locationId ?? null,
        },
      });
    }
  }

  // 4. Food Log entries. Day order: the entry's own date, then the linked
  // activity's day (in its timezone), then the day it was logged as a last resort.
  const activityById = new Map(activities.map((a) => [a.id, a]));
  for (const meal of foodLogs) {
    const linkedAct = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    const timezone = resolveTimezone(linkedAct?.timezone);
    const actDay = linkedAct?.startTime ? dayKeyInTimezone(linkedAct.startTime, timezone) : null;
    const mealDay = dateOnlyKey(meal.date) ?? actDay ?? dayKeyInTimezone(meal.createdAt, timezone);
    if (mealDay !== dayKey) continue;
    // The activity's clock time only applies when the meal sits on the activity's own day.
    const mealTime = actDay === mealDay ? (linkedAct?.startTime ?? null) : null;
    drafts.push({
      key: `food-${meal.id}`,
      entityType: 'food',
      entityId: meal.id,
      lens: 'food',
      title: meal.dish ? `${meal.dish} at ${meal.restaurantName}` : meal.restaurantName,
      subtitle: meal.orderAgain ? 'Would order again' : 'Food log',
      notes: meal.notes ?? null,
      time: mealTime,
      timezone,
      allDay: !mealTime,
      cost: null,
      currency: null,
      rating: meal.rating ?? null,
      photoCount: meal.photos?.length ?? 0,
      confirmationNumber: null,
      point: meal.locationId != null ? toPoint(locationById.get(meal.locationId)) : null,
      endPoint: null,
      place: placeOf(meal.locationId, meal.location),
      endPlace: null,
      legacyTab: 'food-log',
      raw: {
        name: meal.restaurantName,
        dish: meal.dish,
        notes: meal.notes ?? null,
        cost: null,
        currency: null,
        start: null,
        locationId: meal.locationId ?? null,
      },
    });
  }

  // 5. Journal Entries
  for (const entry of journalEntries) {
    const entryDay = dateOnlyKey(entry.date);
    if (entryDay !== dayKey) continue;
    drafts.push({
      key: `journal-${entry.id}`,
      entityType: 'journal',
      entityId: entry.id,
      lens: 'journal',
      title: entry.title || 'Journal Entry',
      subtitle: [entry.mood, entry.weatherNotes].filter(Boolean).join(' · ') || 'Journal',
      notes: entry.content || null,
      time: null,
      timezone: resolveTimezone(null),
      allDay: true,
      cost: null,
      currency: null,
      rating: null,
      photoCount: 0,
      confirmationNumber: null,
      point: null,
      endPoint: null,
      place: placeOf(entry.locationId, entry.location),
      endPlace: null,
      legacyTab: 'journal',
      raw: {
        name: entry.title ?? '',
        notes: entry.content || null,
        cost: null,
        currency: null,
        start: null,
        dateOnly: entryDay,
        locationId: entry.locationId ?? null,
      },
    });
  }

  // 6. Standalone Expenses (skip booking-linked ones so they aren't double-shown)
  for (const expense of expenses) {
    if (
      expense.linkedEntity ||
      expense.activityId ||
      expense.transportationId ||
      expense.lodgingId ||
      expense.customItemId
    ) {
      continue;
    }
    const expDay = dateOnlyKey(expense.date);
    if (expDay !== dayKey) continue;
    drafts.push({
      key: `expense-${expense.id}`,
      entityType: 'expense',
      entityId: expense.id,
      lens: expense.category === 'food' ? 'food' : 'activity',
      title: expense.description,
      subtitle: `Expense · ${titleCase(expense.category)}`,
      notes: expense.notes ?? null,
      time: null,
      timezone: resolveTimezone(null),
      allDay: true,
      cost: expense.amount,
      currency: expense.currency ?? null,
      rating: null,
      photoCount: 0,
      confirmationNumber: null,
      point: null,
      endPoint: null,
      place: null,
      endPlace: null,
      legacyTab: 'budget',
      raw: {
        name: expense.description,
        notes: expense.notes ?? null,
        cost: expense.amount,
        currency: expense.currency ?? null,
        start: null,
        dateOnly: expDay,
      },
    });
  }

  // Sort: timed blocks chronologically first, then all-day blocks in stable order
  drafts.sort((a, b) => {
    if (a.time && b.time) return Date.parse(a.time) - Date.parse(b.time);
    if (a.time && !b.time) return -1;
    if (!a.time && b.time) return 1;
    return a.title.localeCompare(b.title);
  });

  return drafts.map((draft, index) => ({
    ...draft,
    number: index + 1,
  }));
}

/**
 * The key of the stream block an item shows as, or null when the Chronicle has no block for it
 * (custom items). A stay is selected on its check-in block.
 */
export function chronicleBlockKey(
  type: 'activity' | 'lodging' | 'transportation' | 'food' | 'journal' | 'custom',
  id: number
): string | null {
  switch (type) {
    case 'activity':
      return `activity-${id}`;
    case 'transportation':
      return `transportation-${id}`;
    case 'food':
      return `food-${id}`;
    case 'journal':
      return `journal-${id}`;
    case 'lodging':
      return `lodging-${id}-check-in`;
    default:
      return null;
  }
}

export function filterChronicleBlocks(
  blocks: ChronicleBlock[],
  lens: ChronicleLens
): ChronicleBlock[] {
  if (lens === 'all') return blocks;
  if (lens === 'money') return blocks.filter((b) => (b.cost ?? 0) > 0);
  return blocks.filter((b) => b.lens === lens);
}

/**
 * Adapts ChronicleBlock[] to AgendaItem[] so the existing AgendaMap renders
 * numbered pins and route lines with zero duplication.
 */
export function chronicleBlocksToAgendaItems(blocks: ChronicleBlock[]): AgendaItem[] {
  return blocks.map((b) => ({
    key: b.key,
    number: b.number,
    type:
      b.entityType === 'transportation'
        ? 'transportation'
        : b.entityType === 'lodging'
          ? 'lodging'
          : 'activity',
    entityId: b.entityId,
    title: b.title,
    subtitle: b.subtitle,
    time: b.time,
    timezone: b.timezone,
    allDay: b.allDay,
    point: b.point,
    endPoint: b.endPoint,
    tab:
      b.entityType === 'transportation'
        ? 'transportation'
        : b.entityType === 'lodging'
          ? 'lodging'
          : 'activities',
  }));
}
