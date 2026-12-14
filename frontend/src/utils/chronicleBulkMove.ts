import type { Activity } from '../types/activity';
import type { Transportation } from '../types/transportation';
import type { Lodging } from '../types/lodging';
import type { FoodLogEntry } from '../types/foodLog';
import type { CustomItem } from '../types/customItem';
import type { ChronicleBlock } from './dayChronicle';
import { convertDateTimeLocalToISO, convertISOToDateTimeLocal } from './timezone';

/**
 * Pure planning for the Chronicle's bulk "Move to day".
 *
 * Moving an item to another day means shifting the whole item by a whole number
 * of calendar days, in the zone the item's own times are written in. Start and
 * end move together (so durations survive), the wall-clock time of day is kept
 * (so 9pm stays 9pm), and nothing about all-day status changes.
 */

const MS_PER_DAY = 86_400_000;

function parseDayKey(dayKey: string): number {
  const match = dayKey.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Whole calendar days from `fromDay` to `toDay` (both YYYY-MM-DD). */
export function dayDelta(fromDay: string, toDay: string): number {
  return Math.round((parseDayKey(toDay) - parseDayKey(fromDay)) / MS_PER_DAY);
}

/** `dayKey` moved by `delta` calendar days, as YYYY-MM-DD. */
export function addDaysToDayKey(dayKey: string, delta: number): string {
  return new Date(parseDayKey(dayKey) + delta * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Shift an instant by whole calendar days while keeping its wall-clock time in
 * `timezone`. Returns null when the instant is missing or unparseable.
 */
export function shiftInstantByDays(
  iso: string | null | undefined,
  deltaDays: number,
  timezone: string
): string | null {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return null;
  if (deltaDays === 0) return iso;
  // Some engines print midnight as "24:00" under hour12:false.
  const local = convertISOToDateTimeLocal(iso, timezone).replace(/T24:/, 'T00:');
  const [datePart, timePart] = local.split('T');
  return convertDateTimeLocalToISO(`${addDaysToDayKey(datePart, deltaDays)}T${timePart}`, timezone);
}

export type BulkMovePatch =
  | { kind: 'activity'; id: number; data: { startTime?: string | null; endTime?: string | null; allDay?: boolean } }
  | { kind: 'transportation'; id: number; data: { departureTime?: string | null; arrivalTime?: string | null } }
  | { kind: 'lodging'; id: number; data: { checkInDate?: string; checkOutDate?: string | null } }
  | { kind: 'custom'; id: number; data: { startTime?: string | null; endTime?: string | null; allDay?: boolean } }
  | { kind: 'journal'; id: number; data: { entryDate: string } }
  | { kind: 'expense'; id: number; data: { date: string } }
  | { kind: 'food'; id: number; data: { date: string } };

export interface BulkMoveEntities {
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  /** Needed to move meals: only meals with their own date can be shifted. */
  foodLogs?: FoodLogEntry[];
  /** Needed to move custom items. */
  customItems?: CustomItem[];
}

export interface BulkMovePlan {
  patches: BulkMovePatch[];
  /** Selected blocks that cannot be moved (a meal without its own date has none to shift). */
  skipped: ChronicleBlock[];
}

export function planBulkMove(
  blocks: ChronicleBlock[],
  entities: BulkMoveEntities,
  fromDay: string,
  toDay: string,
  resolveEntityTz: (entityTz: string | null | undefined) => string
): BulkMovePlan {
  const delta = dayDelta(fromDay, toDay);
  const patches: BulkMovePatch[] = [];
  const skipped: ChronicleBlock[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    // A stay shows up as check-in, staying and check-out blocks: move it once.
    const identity = `${block.entityType}:${block.entityId}`;
    if (seen.has(identity)) continue;
    seen.add(identity);

    if (block.entityType === 'activity') {
      const a = entities.activities.find((x) => x.id === block.entityId);
      if (!a) { skipped.push(block); continue; }
      const tz = resolveEntityTz(a.timezone);
      const data: { startTime?: string; endTime?: string | null } = {};
      const start = shiftInstantByDays(a.startTime, delta, tz);
      const end = shiftInstantByDays(a.endTime, delta, tz);
      if (start) data.startTime = start;
      if (end) data.endTime = end;
      patches.push({ kind: 'activity', id: a.id, data });
    } else if (block.entityType === 'transportation') {
      const t = entities.transportation.find((x) => x.id === block.entityId);
      if (!t) { skipped.push(block); continue; }
      const startTz = resolveEntityTz(t.startTimezone);
      const endTz = resolveEntityTz(t.endTimezone ?? t.startTimezone);
      const data: { departureTime?: string; arrivalTime?: string | null } = {};
      const dep = shiftInstantByDays(t.departureTime, delta, startTz);
      const arr = shiftInstantByDays(t.arrivalTime, delta, endTz);
      if (dep) data.departureTime = dep;
      if (arr) data.arrivalTime = arr;
      patches.push({ kind: 'transportation', id: t.id, data });
    } else if (block.entityType === 'lodging') {
      const l = entities.lodging.find((x) => x.id === block.entityId);
      if (!l) { skipped.push(block); continue; }
      const tz = resolveEntityTz(l.timezone);
      const data: { checkInDate?: string; checkOutDate?: string | null } = {};
      const checkIn = shiftInstantByDays(l.checkInDate, delta, tz);
      const checkOut = shiftInstantByDays(l.checkOutDate, delta, tz);
      if (checkIn) data.checkInDate = checkIn;
      if (checkOut) data.checkOutDate = checkOut;
      patches.push({ kind: 'lodging', id: l.id, data });
    } else if (block.entityType === 'custom') {
      const c = entities.customItems?.find((x) => x.id === block.entityId);
      if (!c) { skipped.push(block); continue; }
      const tz = resolveEntityTz(c.timezone);
      const data: { startTime?: string; endTime?: string | null } = {};
      const start = shiftInstantByDays(c.startTime, delta, tz);
      const end = shiftInstantByDays(c.endTime, delta, tz);
      if (start) data.startTime = start;
      if (end) data.endTime = end;
      patches.push({ kind: 'custom', id: c.id, data });
    } else if (block.entityType === 'journal') {
      patches.push({ kind: 'journal', id: block.entityId, data: { entryDate: toDay } });
    } else if (block.entityType === 'food') {
      const meal = entities.foodLogs?.find((x) => x.id === block.entityId);
      const day = meal?.date?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
      if (!meal || !day) { skipped.push(block); continue; }
      patches.push({ kind: 'food', id: meal.id, data: { date: addDaysToDayKey(day, delta) } });
    } else if (block.entityType === 'expense') {
      patches.push({ kind: 'expense', id: block.entityId, data: { date: toDay } });
    } else {
      skipped.push(block);
    }
  }

  return { patches, skipped };
}

export type CheckOutMovePlan =
  | { ok: true; patch: Extract<BulkMovePatch, { kind: 'lodging' }> }
  /** `not-after-check-in`: the new check-out would not come after the check-in. `unavailable`: the stay or its check-out is missing. */
  | { ok: false; reason: 'not-after-check-in' | 'unavailable' };

/**
 * Plan for dragging a stay's check-out card to another day: only `checkOutDate` moves, keeping its
 * wall-clock time in the stay's zone. (Dragging the check-in card moves the whole stay with
 * {@link planBulkMove}.) Fails when the new check-out would not be after the check-in.
 */
export function planCheckOutMove(
  stayId: number,
  lodging: Lodging[],
  fromDay: string,
  toDay: string,
  resolveEntityTz: (entityTz: string | null | undefined) => string
): CheckOutMovePlan {
  const stay = lodging.find((x) => x.id === stayId);
  if (!stay) return { ok: false, reason: 'unavailable' };
  const checkOut = shiftInstantByDays(stay.checkOutDate, dayDelta(fromDay, toDay), resolveEntityTz(stay.timezone));
  if (!checkOut) return { ok: false, reason: 'unavailable' };
  if (stay.checkInDate && new Date(checkOut).getTime() <= new Date(stay.checkInDate).getTime()) {
    return { ok: false, reason: 'not-after-check-in' };
  }
  return { ok: true, patch: { kind: 'lodging', id: stay.id, data: { checkOutDate: checkOut } } };
}
