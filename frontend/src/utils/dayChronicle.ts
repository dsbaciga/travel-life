import type { Activity } from '../types/activity';
import type { Transportation } from '../types/transportation';
import type { Lodging } from '../types/lodging';
import type { Location } from '../types/location';
import type { JournalEntry } from '../types/journalEntry';
import type { FoodLogEntry } from '../types/foodLog';
import type { TripExpense } from '../types/expense';
import type { AgendaItem, AgendaPoint, LocationLink } from './dayAgenda';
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
  /** Legacy trip tab for fallback editing/deep-linking. */
  legacyTab: TabId;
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

function toPoint(
  place: { latitude?: number | null; longitude?: number | null } | null | undefined
): AgendaPoint | null {
  if (!place) return null;
  const latitude = Number(place.latitude);
  const longitude = Number(place.longitude);
  if (place.latitude == null || place.longitude == null) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function titleCase(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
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

  const linkedPoint = (
    sourceType: string,
    sourceId: number,
    ownLocationId: number | null | undefined
  ): AgendaPoint | null => {
    const own = ownLocationId != null ? toPoint(locationById.get(ownLocationId)) : null;
    if (own) return own;
    for (const link of locationLinks) {
      if (link.sourceType !== sourceType || link.sourceId !== sourceId) continue;
      const pt = toPoint(locationById.get(link.targetId));
      if (pt) return pt;
    }
    return null;
  };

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
      legacyTab: 'activities',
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
      point: toPoint(leg.fromLocation) ?? linkedPoint('TRANSPORTATION', leg.id, leg.fromLocationId),
      endPoint: toPoint(leg.toLocation) ?? (leg.toLocationId != null ? toPoint(locationById.get(leg.toLocationId)) : null),
      legacyTab: 'transportation',
    });
  }

  // 3. Lodging (check-in, check-out, or ongoing stay)
  for (const stay of lodging) {
    const timezone = resolveTimezone(stay.timezone);
    const checkInDay = stay.checkInDate ? dayKeyInTimezone(stay.checkInDate, timezone) : null;
    const checkOutDay = stay.checkOutDate ? dayKeyInTimezone(stay.checkOutDate, timezone) : null;
    if (!checkInDay && !checkOutDay) continue;

    let stayRole: 'check-in' | 'check-out' | 'staying' | null = null;
    if (checkInDay === dayKey) stayRole = 'check-in';
    else if (checkOutDay === dayKey) stayRole = 'check-out';
    else if (checkInDay && checkOutDay && dayKey > checkInDay && dayKey < checkOutDay) {
      stayRole = 'staying';
    }
    if (!stayRole) continue;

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
      cost: stayRole === 'check-in' ? (stay.cost ?? null) : null,
      currency: stayRole === 'check-in' ? (stay.currency ?? null) : null,
      rating: null,
      photoCount: 0,
      confirmationNumber: stay.confirmationNumber ?? null,
      point: linkedPoint('LODGING', stay.id, stay.locationId) ?? toPoint(stay.location),
      endPoint: null,
      legacyTab: 'lodging',
    });
  }

  // 4. Food Log entries (matched by linked activity date or createdAt day)
  const activityById = new Map(activities.map((a) => [a.id, a]));
  for (const meal of foodLogs) {
    const linkedAct = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    const timezone = resolveTimezone(linkedAct?.timezone);
    const mealInstant = linkedAct?.startTime ?? meal.createdAt;
    if (dayKeyInTimezone(mealInstant, timezone) !== dayKey) continue;
    drafts.push({
      key: `food-${meal.id}`,
      entityType: 'food',
      entityId: meal.id,
      lens: 'food',
      title: meal.dish ? `${meal.restaurantName} — ${meal.dish}` : meal.restaurantName,
      subtitle: meal.orderAgain ? 'Would order again' : 'Food log',
      notes: meal.notes ?? null,
      time: linkedAct?.startTime ?? null,
      timezone,
      allDay: !linkedAct?.startTime,
      cost: null,
      currency: null,
      rating: meal.rating ?? null,
      photoCount: meal.photos?.length ?? 0,
      confirmationNumber: null,
      point: meal.locationId != null ? toPoint(locationById.get(meal.locationId)) : null,
      endPoint: null,
      legacyTab: 'food-log',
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
      legacyTab: 'journal',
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
      legacyTab: 'budget',
    });
  }

  // Sort: timed blocks chronologically first, then all-day blocks in stable order
  drafts.sort((a, b) => {
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time && !b.time) return -1;
    if (!a.time && b.time) return 1;
    return a.title.localeCompare(b.title);
  });

  return drafts.map((draft, index) => ({
    ...draft,
    number: index + 1,
  }));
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
