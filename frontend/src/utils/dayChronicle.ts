import type { Activity } from '../types/activity';
import type { FlightTracking, Transportation } from '../types/transportation';
import type { Lodging } from '../types/lodging';
import type { Location } from '../types/location';
import type { JournalEntry } from '../types/journalEntry';
import type { FoodLogEntry } from '../types/foodLog';
import type { TripExpense } from '../types/expense';
import type { CustomItem } from '../types/customItem';
import {
  createLinkedPointResolver,
  titleCase,
  toPoint,
  type AgendaPoint,
  type LocationLink,
} from './agendaPoints';
import type { AgendaItem } from './dayAgenda';
import { dayKeyInTimezone } from './timezone';

export type ChronicleLens =
  | 'all'
  | 'logistics'
  | 'activity'
  | 'food'
  | 'journal'
  | 'money'
  | 'custom';

export type ChronicleEntityType =
  | 'activity'
  | 'transportation'
  | 'lodging'
  | 'food'
  | 'journal'
  | 'expense'
  | 'custom';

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
  lens: Exclude<ChronicleLens, 'all' | 'money' | 'custom'>;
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
  /** True when the place behind `point` is marked "hidden from trip maps entirely". The route replay skips it. */
  pointHidden?: boolean;
  /** True when the place behind `endPoint` is marked hidden from trip maps. */
  endPointHidden?: boolean;
  /** The item's place (a transport's start), or null. */
  place?: ChroniclePlace | null;
  /** Transport only: the place the journey ends at. */
  endPlace?: ChroniclePlace | null;
  /** Transport only: the two endpoint names the title joins, so a row can draw an arrow between them. */
  fromName?: string | null;
  toName?: string | null;
  /** Flight transport only: the live status (gate, terminal, delays, baggage) the trip already loaded. */
  flightTracking?: FlightTracking | null;
  /** Lodging only: which part of the stay this block shows. */
  stayRole?: StayRole;
  /** True for an item with no day yet. Never part of a day's stream; the Triage tray lists these. */
  unscheduled?: boolean;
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
  /** The entity's own stored time zone (a transport's departure zone), or null when it follows the trip. */
  timezone?: string | null;
  /** Activity and custom item: the stored end instant. */
  endTime?: string | null;
  /** Activity: its category. Expense: its budget category. */
  category?: string | null;
  /** Activity only. */
  description?: string | null;
  /** Activity and stay: the booking link. A custom item's link goes here too. */
  bookingUrl?: string | null;
  /** Activity only. */
  bookingReference?: string | null;
  /** Transport, stay and custom item. */
  confirmationNumber?: string | null;
  /** Transport only. */
  transportType?: string;
  fromName?: string | null;
  toName?: string | null;
  arrivalTime?: string | null;
  /** Transport only: the arrival zone, or null when it follows the departure. */
  endTimezone?: string | null;
  carrier?: string | null;
  vehicleNumber?: string | null;
  /** Stay only: both stored instants, so a zone change can move them together. */
  checkIn?: string | null;
  checkOut?: string | null;
  /** Stay only: an address saved on an older stay. New stays take theirs from the linked place. */
  address?: string | null;
  stayType?: string;
  /** Food only. */
  orderAgain?: boolean;
  /** Custom item only. */
  customTypeId?: number | null;
  /** Transport and stay: the loyalty program the booking was made under. */
  loyaltyProgramId?: number | null;
  /** Activity only: the activity this one sits under. */
  parentId?: number | null;
  /** Activity only. */
  dietaryTags?: string[] | null;
  /** Expense only: the whole stored expense (payer, split, receipt, conversion, linked booking). */
  expense?: TripExpense;
  /** Food only: the whole stored entry (its photos and the dining stop it points at). */
  meal?: FoodLogEntry;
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
  /** The trip's custom items. Optional so a caller that has none yet still builds a stream. */
  customItems?: CustomItem[];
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

type Draft = Omit<ChronicleBlock, 'number'>;

/**
 * The wording of a row, in one place. The Chronicle, the dashboard's Today and the
 * shared trip page all take their titles from here.
 */

/** "Check in: Hotel Alfama", "Check out: Hotel Alfama" or "Staying at Hotel Alfama". */
export function stayRowTitle(role: StayRole, name: string): string {
  if (role === 'check-in') return `Check in: ${name}`;
  if (role === 'check-out') return `Check out: ${name}`;
  return `Staying at ${name}`;
}

/** "Lisbon to Porto" as text (a row may draw an arrow between the names), or the kind when a name is missing. */
export function transportRowTitle(
  from: string | null | undefined,
  to: string | null | undefined,
  type: string
): string {
  return from && to ? `${from} to ${to}` : titleCase(type);
}

/** What an entry with no title of its own is called. */
export const UNTITLED_JOURNAL_ENTRY = 'Untitled entry';

/** The lookups and per-entity block builders the day stream and the unscheduled list share. */
function createDraftFactories({
  locations,
  locationLinks,
}: Pick<DayChronicleInput, 'locations' | 'locationLinks'>) {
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

  /** The place `linkedPoint` pins an item to: its own place when it has coordinates, else the first linked one that does. */
  const linkedLocation = (
    sourceType: string,
    sourceId: number,
    ownLocationId: number | null | undefined
  ): Location | undefined => {
    const own = ownLocationId != null ? locationById.get(ownLocationId) : undefined;
    if (own && toPoint(own)) return own;
    for (const link of locationLinks) {
      if (link.sourceType !== sourceType || link.sourceId !== sourceId) continue;
      const target = locationById.get(link.targetId);
      if (target && toPoint(target)) return target;
    }
    return undefined;
  };

  /** Whether the place behind an item's pin is hidden from trip maps. Spread into a draft; empty when not hidden. */
  const hiddenPin = (
    sourceType: string,
    sourceId: number,
    ownLocationId: number | null | undefined
  ): { pointHidden?: true } => {
    const place =
      linkedLocation(sourceType, sourceId, ownLocationId) ??
      (ownLocationId != null ? locationById.get(ownLocationId) : undefined);
    return place?.excludeFromMap ? { pointHidden: true } : {};
  };

  const activityDraft = (activity: Activity, timezone: string): Draft => ({
    key: `activity-${activity.id}`,
    entityType: 'activity',
    entityId: activity.id,
    lens: 'activity',
    title: activity.name,
    subtitle: [activity.category, activity.location?.name].filter(Boolean).join(' · ') || null,
    notes: activity.notes || activity.description || null,
    time: activity.allDay ? null : activity.startTime,
    timezone,
    allDay: activity.allDay || !activity.startTime,
    cost: activity.cost ?? null,
    currency: activity.currency ?? null,
    rating: null,
    photoCount: 0,
    confirmationNumber: activity.bookingReference ?? null,
    point: linkedPoint('ACTIVITY', activity.id, activity.locationId) ?? toPoint(activity.location),
    endPoint: null,
    ...hiddenPin('ACTIVITY', activity.id, activity.locationId),
    place: placeOf(activity.locationId, activity.location),
    endPlace: null,
    raw: {
      name: activity.name,
      notes: activity.notes ?? null,
      cost: activity.cost ?? null,
      currency: activity.currency ?? null,
      start: activity.startTime,
      locationId: activity.locationId ?? null,
      timezone: activity.timezone ?? null,
      endTime: activity.endTime ?? null,
      category: activity.category ?? null,
      description: activity.description ?? null,
      bookingUrl: activity.bookingUrl ?? null,
      bookingReference: activity.bookingReference ?? null,
      parentId: activity.parentId ?? null,
      dietaryTags: activity.dietaryTags ?? null,
    },
  });

  const transportDraft = (leg: Transportation, timezone: string): Draft => {
    const from = leg.fromLocation?.name || leg.fromLocationName;
    const to = leg.toLocation?.name || leg.toLocationName;
    const carrier = [leg.carrier, leg.vehicleNumber].filter(Boolean).join(' ');
    return {
      key: `transportation-${leg.id}`,
      entityType: 'transportation',
      entityId: leg.id,
      lens: 'logistics',
      title: transportRowTitle(from, to, leg.type),
      // The carrier and number; the kind of transport only when the title does not say it already.
      subtitle: carrier || (from && to ? titleCase(leg.type) : null),
      fromName: from || null,
      toName: to || null,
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
      ...hiddenPin('TRANSPORTATION', leg.id, leg.fromLocationId),
      ...(leg.toLocationId != null && locationById.get(leg.toLocationId)?.excludeFromMap
        ? { endPointHidden: true as const }
        : {}),
      place: placeOf(leg.fromLocationId, leg.fromLocation),
      endPlace: placeOf(leg.toLocationId, leg.toLocation),
      flightTracking: leg.type === 'flight' ? (leg.flightTracking ?? null) : null,
      raw: {
        name: '',
        notes: leg.notes ?? null,
        cost: leg.cost ?? null,
        currency: leg.currency ?? null,
        start: leg.departureTime,
        locationId: leg.fromLocationId ?? null,
        endLocationId: leg.toLocationId ?? null,
        timezone: leg.startTimezone ?? null,
        endTimezone: leg.endTimezone ?? null,
        transportType: leg.type,
        fromName: leg.fromLocationName ?? null,
        toName: leg.toLocationName ?? null,
        arrivalTime: leg.arrivalTime ?? null,
        carrier: leg.carrier ?? null,
        vehicleNumber: leg.vehicleNumber ?? null,
        confirmationNumber: leg.confirmationNumber ?? null,
        loyaltyProgramId: leg.loyaltyProgramId ?? null,
      },
    };
  };

  const lodgingDraft = (stay: Lodging, timezone: string, stayRole: StayRole): Draft => {
    const time =
      stayRole === 'check-in' ? stay.checkInDate : stayRole === 'check-out' ? stay.checkOutDate : null;
    const title = stayRowTitle(stayRole, stay.name);
    return {
      key: `lodging-${stay.id}-${stayRole}`,
      entityType: 'lodging',
      entityId: stay.id,
      lens: 'logistics',
      title,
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
      ...hiddenPin('LODGING', stay.id, stay.locationId),
      place: placeOf(stay.locationId, stay.location),
      endPlace: null,
      stayRole,
      raw: {
        name: stay.name,
        notes: stay.notes ?? null,
        cost: stay.cost ?? null,
        currency: stay.currency ?? null,
        start: time,
        locationId: stay.locationId ?? null,
        timezone: stay.timezone ?? null,
        confirmationNumber: stay.confirmationNumber ?? null,
        bookingUrl: stay.bookingUrl ?? null,
        stayType: stay.type,
        address: stay.address ?? null,
        checkIn: stay.checkInDate ?? null,
        checkOut: stay.checkOutDate ?? null,
        loyaltyProgramId: stay.loyaltyProgramId ?? null,
      },
    };
  };

  const customDraft = (item: CustomItem, timezone: string): Draft => ({
    key: `custom-${item.id}`,
    entityType: 'custom',
    entityId: item.id,
    lens: 'activity',
    title: item.name,
    subtitle: [item.type?.name, item.location?.name].filter(Boolean).join(' · ') || null,
    notes: item.notes ?? null,
    time: item.allDay ? null : item.startTime,
    timezone,
    allDay: item.allDay || !item.startTime,
    cost: item.cost ?? null,
    currency: item.currency ?? null,
    rating: null,
    photoCount: 0,
    confirmationNumber: item.confirmationNumber ?? null,
    point: linkedPoint('CUSTOM_ITEM', item.id, item.locationId) ?? toPoint(item.location),
    endPoint: null,
    ...hiddenPin('CUSTOM_ITEM', item.id, item.locationId),
    place: placeOf(item.locationId, item.location),
    endPlace: null,
    raw: {
      name: item.name,
      notes: item.notes ?? null,
      cost: item.cost ?? null,
      currency: item.currency ?? null,
      start: item.startTime,
      locationId: item.locationId ?? null,
      timezone: item.timezone ?? null,
      endTime: item.endTime ?? null,
      bookingUrl: item.url ?? null,
      confirmationNumber: item.confirmationNumber ?? null,
      customTypeId: item.typeId ?? null,
    },
  });

  /** `day` is the calendar day the meal sits on, or null when it has none yet. */
  const foodDraft = (
    meal: FoodLogEntry,
    timezone: string,
    day: string | null,
    time: string | null
  ): Draft => ({
    key: `food-${meal.id}`,
    entityType: 'food',
    entityId: meal.id,
    lens: 'food',
    title: meal.dish ? `${meal.dish} at ${meal.restaurantName}` : meal.restaurantName,
    subtitle: meal.orderAgain ? 'Would order again' : null,
    notes: meal.notes ?? null,
    time,
    timezone,
    allDay: !time,
    cost: null,
    currency: null,
    rating: meal.rating ?? null,
    photoCount: meal.photos?.length ?? 0,
    confirmationNumber: null,
    point: meal.locationId != null ? toPoint(locationById.get(meal.locationId)) : null,
    endPoint: null,
    ...(meal.locationId != null && locationById.get(meal.locationId)?.excludeFromMap
      ? { pointHidden: true as const }
      : {}),
    place: placeOf(meal.locationId, meal.location),
    endPlace: null,
    raw: {
      name: meal.restaurantName,
      dish: meal.dish,
      notes: meal.notes ?? null,
      cost: null,
      currency: null,
      start: null,
      dateOnly: day,
      locationId: meal.locationId ?? null,
      orderAgain: meal.orderAgain ?? false,
      meal,
    },
  });

  /** `day` is the entry's calendar day, or null for a trip-level entry. */
  const journalDraft = (entry: JournalEntry, timezone: string, day: string | null): Draft => ({
    key: `journal-${entry.id}`,
    entityType: 'journal',
    entityId: entry.id,
    lens: 'journal',
    title: entry.title || UNTITLED_JOURNAL_ENTRY,
    subtitle:
      [entry.mood, entry.weatherNotes].filter(Boolean).join(' · ') || (day ? null : 'Whole trip'),
    notes: entry.content || null,
    time: null,
    timezone,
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
    raw: {
      name: entry.title ?? '',
      notes: entry.content || null,
      cost: null,
      currency: null,
      start: null,
      dateOnly: day,
      locationId: entry.locationId ?? null,
    },
  });

  /** `day` is the expense's calendar day, or null when it has none yet. */
  const expenseDraft = (expense: TripExpense, timezone: string, day: string | null): Draft => ({
    key: `expense-${expense.id}`,
    entityType: 'expense',
    entityId: expense.id,
    lens: expense.category === 'food' ? 'food' : 'activity',
    title: expense.description,
    subtitle: titleCase(expense.category),
    notes: expense.notes ?? null,
    time: null,
    timezone,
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
    raw: {
      name: expense.description,
      notes: expense.notes ?? null,
      cost: expense.amount,
      currency: expense.currency ?? null,
      start: null,
      dateOnly: day,
      category: expense.category,
      expense,
    },
  });

  return {
    locationById,
    placeOf,
    linkedPoint,
    activityDraft,
    transportDraft,
    lodgingDraft,
    customDraft,
    foodDraft,
    journalDraft,
    expenseDraft,
  };
}

/**
 * A standalone expense: not tied to a booking. Booking-linked expenses are left out because the
 * booking's own block carries the cost. An expense linked to a custom item is left out only when
 * that item is in the data, so while the items are missing it still counts as spend.
 */
function isStandaloneExpense(expense: TripExpense, customItemIds: Set<number>): boolean {
  return !(
    expense.linkedEntity ||
    expense.activityId ||
    expense.transportationId ||
    expense.lodgingId ||
    (expense.customItemId != null && customItemIds.has(expense.customItemId))
  );
}

/**
 * Builds the unified chronological stream for one calendar day of a trip.
 *
 * Unifies Activities, Transportation, Lodging, Custom items, Journal Entries, Food Logs, and
 * standalone Expenses (booking-linked expenses are omitted because their parent
 * activity/transport/lodging/custom block already carries the cost).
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
  customItems = [],
  dayKey,
  resolveTimezone,
}: DayChronicleInput): ChronicleBlock[] {
  const { activityDraft, transportDraft, lodgingDraft, customDraft, foodDraft, journalDraft, expenseDraft } =
    createDraftFactories({ locations, locationLinks });

  const drafts: Draft[] = [];

  // 1. Activities
  for (const activity of activities) {
    if (!activity.startTime) continue;
    const timezone = resolveTimezone(activity.timezone);
    if (dayKeyInTimezone(activity.startTime, timezone) !== dayKey) continue;
    drafts.push(activityDraft(activity, timezone));
  }

  // 2. Transportation
  for (const leg of transportation) {
    if (!leg.departureTime) continue;
    const timezone = resolveTimezone(leg.startTimezone);
    if (dayKeyInTimezone(leg.departureTime, timezone) !== dayKey) continue;
    drafts.push(transportDraft(leg, timezone));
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
    for (const stayRole of roles) drafts.push(lodgingDraft(stay, timezone, stayRole));
  }

  // 3b. Custom items (timed or all-day, in their own zone)
  for (const item of customItems) {
    if (!item.startTime) continue;
    const timezone = resolveTimezone(item.timezone);
    if (dayKeyInTimezone(item.startTime, timezone) !== dayKey) continue;
    drafts.push(customDraft(item, timezone));
  }

  // 4. Food Log entries. Day order: the entry's own date, then the linked activity's day (in its
  // timezone). A meal with neither has no day yet and waits in the Triage tray.
  const activityById = new Map(activities.map((a) => [a.id, a]));
  for (const meal of foodLogs) {
    const linkedAct = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    const timezone = resolveTimezone(linkedAct?.timezone);
    const actDay = linkedAct?.startTime ? dayKeyInTimezone(linkedAct.startTime, timezone) : null;
    const mealDay = dateOnlyKey(meal.date) ?? actDay;
    if (mealDay !== dayKey) continue;
    // The activity's clock time only applies when the meal sits on the activity's own day.
    const mealTime = actDay === mealDay ? (linkedAct?.startTime ?? null) : null;
    drafts.push(foodDraft(meal, timezone, dateOnlyKey(meal.date), mealTime));
  }

  // 5. Journal Entries
  for (const entry of journalEntries) {
    const entryDay = dateOnlyKey(entry.date);
    if (entryDay !== dayKey) continue;
    drafts.push(journalDraft(entry, resolveTimezone(null), entryDay));
  }

  // 6. Standalone Expenses
  const customItemIds = new Set(customItems.map((item) => item.id));
  for (const expense of expenses) {
    if (!isStandaloneExpense(expense, customItemIds)) continue;
    const expDay = dateOnlyKey(expense.date);
    if (expDay !== dayKey) continue;
    drafts.push(expenseDraft(expense, resolveTimezone(null), expDay));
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

/** What an unscheduled item is called in a list: a stay by its name, not "Check-in: name". */
export function unscheduledTitle(block: ChronicleBlock): string {
  return block.entityType === 'lodging' ? block.raw?.name || block.title : block.title;
}

export type UnscheduledChronicleInput = Pick<
  DayChronicleInput,
  'activities' | 'transportation' | 'locations' | 'locationLinks' | 'resolveTimezone'
> & {
  customItems?: CustomItem[];
  /** Meals, journal entries and expenses with no day are listed too when these are given. */
  foodLogs?: FoodLogEntry[];
  journalEntries?: JournalEntry[];
  expenses?: TripExpense[];
};

/**
 * The items that have no day yet, as Inspector-ready blocks: activities and custom items with no
 * start, transport with no departure, meals and expenses with no date (a meal linked to a dated
 * activity still has that day), and trip-level journal entries. Stays are never here: their
 * check-in and check-out are required in the database, so a stay always has a day. They are
 * numbered 0 and flagged `unscheduled`, and never join a day's stream or the map.
 */
export function buildUnscheduledChronicle({
  activities,
  transportation,
  customItems = [],
  foodLogs = [],
  journalEntries = [],
  expenses = [],
  locations,
  locationLinks,
  resolveTimezone,
}: UnscheduledChronicleInput): ChronicleBlock[] {
  const { activityDraft, transportDraft, customDraft, foodDraft, journalDraft, expenseDraft } =
    createDraftFactories({ locations, locationLinks });
  const drafts: Draft[] = [];
  for (const a of activities) {
    if (!a.startTime) drafts.push(activityDraft(a, resolveTimezone(a.timezone)));
  }
  for (const t of transportation) {
    if (!t.departureTime) drafts.push(transportDraft(t, resolveTimezone(t.startTimezone)));
  }
  for (const item of customItems) {
    if (!item.startTime) drafts.push(customDraft(item, resolveTimezone(item.timezone)));
  }
  const activityById = new Map(activities.map((a) => [a.id, a]));
  for (const meal of foodLogs) {
    if (dateOnlyKey(meal.date)) continue;
    const linkedAct = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    // A meal that follows a dated activity has a day: it shows in the stream.
    if (linkedAct?.startTime) continue;
    drafts.push(foodDraft(meal, resolveTimezone(linkedAct?.timezone), null, null));
  }
  for (const entry of journalEntries) {
    if (!dateOnlyKey(entry.date)) drafts.push(journalDraft(entry, resolveTimezone(null), null));
  }
  const customItemIds = new Set(customItems.map((item) => item.id));
  for (const expense of expenses) {
    if (isStandaloneExpense(expense, customItemIds) && !dateOnlyKey(expense.date)) {
      drafts.push(expenseDraft(expense, resolveTimezone(null), null));
    }
  }
  return drafts.map((draft) => ({ ...draft, number: 0, unscheduled: true, time: null, allDay: true }));
}

/**
 * The key of the stream block an item shows as. A stay is selected on its check-in block.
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
    case 'custom':
      return `custom-${id}`;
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
  // Custom items only: they sit under the Activities lens too, so this narrows by kind, not by lens.
  if (lens === 'custom') return blocks.filter((b) => b.entityType === 'custom');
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
    type: b.entityType,
    entityId: b.entityId,
    title: b.title,
    subtitle: b.subtitle,
    time: b.time,
    timezone: b.timezone,
    allDay: b.allDay,
    point: b.point,
    endPoint: b.endPoint,
    fromName: b.fromName ?? null,
    toName: b.toName ?? null,
  }));
}
