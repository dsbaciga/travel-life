import type { Activity } from '../types/activity';
import type { Transportation } from '../types/transportation';
import type { Lodging } from '../types/lodging';
import type { Location } from '../types/location';
import type { JournalEntry } from '../types/journalEntry';
import type { FoodLogEntry } from '../types/foodLog';
import type { TripExpense } from '../types/expense';
import type { CustomItem } from '../types/customItem';
import { buildDayChronicle, type ChronicleBlock, type ChronicleEntityType } from './dayChronicle';
import type { AgendaPoint, LocationLink } from './agendaPoints';

export {
  createLinkedPointResolver,
  titleCase,
  toPoint,
  type AgendaPoint,
  type LocationLink,
} from './agendaPoints';

export type AgendaItemType = ChronicleEntityType;

/**
 * One row of a day's agenda, taken from the Chronicle's block for that item so the dashboard and the
 * Chronicle always list the same things in the same words.
 */
export interface AgendaItem {
  /** Stable across renders, unique within a day. */
  key: string;
  /**
   * 1-based position among the day's timed stops, shown in the list and on the pin. 0 for an
   * untimed item (all-day, ongoing stay, meal, journal entry, expense): it is listed under "Also
   * today", has no number and no pin.
   */
  number: number;
  type: AgendaItemType;
  /** Id of the underlying entity. */
  entityId: number;
  title: string;
  subtitle: string | null;
  /** The instant the item starts, or null when it has no time of day. */
  time: string | null;
  /** The zone `time` should be shown in. Already resolved; never UTC by default. */
  timezone: string;
  /** No time of day to show (all-day activity, ongoing stay, meal, journal entry, expense). */
  allDay: boolean;
  /** Where the pin goes. Null when nothing gives this item coordinates. */
  point: AgendaPoint | null;
  /** Transportation only: where it ends, for drawing the leg. */
  endPoint: AgendaPoint | null;
  /** The place behind `point` / `endPoint` is marked "exclude from map". The list still counts it as a place. */
  pointHidden?: boolean;
  endPointHidden?: boolean;
  /** Transport only: the two endpoint names, so a row can draw an arrow between them. */
  fromName?: string | null;
  toName?: string | null;
}

export interface DayAgendaInput {
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  /** The trip's locations, used to give linked items a pin. */
  locations: Location[];
  /** Entity links whose target is a location. */
  locationLinks: LocationLink[];
  /** Custom items, meals, journal entries and expenses join the day when given. */
  customItems?: CustomItem[];
  foodLogs?: FoodLogEntry[];
  journalEntries?: JournalEntry[];
  expenses?: TripExpense[];
  /** YYYY-MM-DD, the day to build. */
  dayKey: string;
  /**
   * Resolves the zone an entity's times are shown in. Receives the entity's
   * own timezone; the caller appends the trip's and the user's.
   */
  resolveTimezone: (entityTimezone: string | null | undefined) => string;
}

/** The agenda row for a Chronicle block. The block keeps its own title, subtitle and zone. */
export function chronicleBlockToAgendaItem(block: ChronicleBlock, number: number): AgendaItem {
  return {
    // A stay's ongoing block keeps the `-stay` key the dashboard's day list filters on.
    key: block.key.replace(/-staying$/, '-stay'),
    number,
    type: block.entityType,
    entityId: block.entityId,
    title: block.title,
    subtitle: block.subtitle,
    time: block.time,
    timezone: block.timezone,
    allDay: block.allDay,
    point: number > 0 ? block.point : null,
    endPoint: number > 0 ? block.endPoint : null,
    ...(block.pointHidden ? { pointHidden: true } : {}),
    ...(block.endPointHidden ? { endPointHidden: true } : {}),
    fromName: block.fromName ?? null,
    toName: block.toName ?? null,
  };
}

/**
 * Build the agenda for one calendar day of a trip from the Chronicle's day stream, so it holds
 * the same items, order, labels and per-item time zones.
 *
 * Timed items come first in time order and are numbered 1..n (the number on the map pin); untimed
 * items follow with number 0. Timed stops keep the Chronicle's own numbers.
 */
export function buildDayAgenda({
  customItems,
  foodLogs = [],
  journalEntries = [],
  expenses = [],
  ...rest
}: DayAgendaInput): AgendaItem[] {
  const blocks = buildDayChronicle({ ...rest, customItems, foodLogs, journalEntries, expenses });
  return blocks.map((block) => chronicleBlockToAgendaItem(block, block.time ? block.number : 0));
}

/**
 * Every calendar day from `startDate` to `endDate` inclusive, as YYYY-MM-DD.
 * Trip dates are date-only values stored at UTC midnight, so the range is
 * walked in UTC on purpose (see the date-only exception in CLAUDE.md).
 */
export function tripDayKeys(
  startDate: string | null | undefined,
  endDate: string | null | undefined
): string[] {
  if (!startDate) return [];
  const start = Date.parse(`${startDate.split('T')[0]}T00:00:00Z`);
  const end = endDate ? Date.parse(`${endDate.split('T')[0]}T00:00:00Z`) : start;
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];

  const days: string[] = [];
  // Cap at two years so a typo in an end date cannot build a huge list.
  for (let t = start; t <= end && days.length < 731; t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}
