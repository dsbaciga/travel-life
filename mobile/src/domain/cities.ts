/**
 * View models for the trip's Cities view: one place's items as rows, and a photo's thumbnail
 * source. The grouping itself is `groupTripByCity` in `@travel-life/shared`, the same rules the
 * server's `GET /trips/:id/cities` uses, so the view works with no connection.
 */

import type { CityPlace, EntityId, PhotoDto, SyncEntityKind } from '@travel-life/shared';
import { dayKeyInTimezone, formatDateOnly, formatTimeInTimezone } from '@travel-life/shared';

export interface CityItemRow {
  key: string;
  /** The kind whose edit screen a tap opens. */
  kind: Extract<
    SyncEntityKind,
    'ACTIVITY' | 'LODGING' | 'CUSTOM_ITEM' | 'FOOD_LOG' | 'JOURNAL_ENTRY' | 'TRANSPORTATION'
  >;
  id: EntityId;
  /** Short type label shown above the title ("Stay", "Meal"). */
  typeLabel: string;
  title: string;
  /** Day and time, in the item's own zone; null when it has no date. */
  when: string | null;
  /** Sort key (ms); items without a date go last. */
  sortMs: number;
}

const TRANSPORT_LABEL: Readonly<Record<string, string>> = {
  flight: 'Flight',
  train: 'Train',
  bus: 'Bus',
  car: 'Drive',
  ferry: 'Ferry',
  bicycle: 'Bike',
  walk: 'Walk',
  other: 'Transit',
};

const SHORT_DAY = { weekday: 'short', month: 'short', day: 'numeric' } as const;

/** Resolves an item's display zone: entity, then trip, then user, then device. Never bare UTC. */
export type ResolveZone = (...candidates: (string | null | undefined)[]) => string;

const ms = (iso: string | null | undefined): number => {
  const value = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(value) ? Number.POSITIVE_INFINITY : value;
};

/** "Mon, May 4 · 3:30 PM" in `zone`, or just the day for an all-day item. */
export function describeWhen(iso: string | null, zone: string, allDay = false): string | null {
  if (!iso) return null;
  const day = formatDateOnly(`${dayKeyInTimezone(iso, zone)}T00:00:00Z`, SHORT_DAY);
  return allDay ? day : `${day} · ${formatTimeInTimezone(iso, zone)}`;
}

/**
 * A group's first date as "May 4". It is the earliest of instants (an activity start) and date-only
 * values (a journal day, stored as UTC midnight), so a value at exactly UTC midnight is read as the
 * calendar day it names; anything else is read on `zone`'s clock.
 */
export function describeFirstDate(iso: string | null, zone: string): string | null {
  if (!iso) return null;
  const dateOnly = /T00:00:00(\.0+)?Z$/.test(iso);
  const key = dateOnly ? iso.slice(0, 10) : dayKeyInTimezone(iso, zone);
  return formatDateOnly(`${key}T00:00:00Z`, { month: 'short', day: 'numeric' });
}

/** A date-only value (UTC midnight) as "Mon, May 4". */
export const describeDay = (iso: string | null | undefined): string | null =>
  iso ? formatDateOnly(iso, SHORT_DAY) : null;

/** Everything at one place, in time order, undated items last. */
export function placeItemRows(
  entry: Pick<CityPlace, 'activities' | 'lodging' | 'customItems' | 'foodLog' | 'journal' | 'transportation'>,
  tripTimezone: string | null | undefined,
  resolveZone: ResolveZone
): CityItemRow[] {
  const rows: CityItemRow[] = [];

  for (const activity of entry.activities) {
    const zone = resolveZone(activity.timezone, tripTimezone);
    rows.push({
      key: `ACTIVITY:${activity.id}`,
      kind: 'ACTIVITY',
      id: activity.id,
      typeLabel: 'Activity',
      title: activity.name,
      when: describeWhen(activity.startTime, zone, activity.allDay),
      sortMs: ms(activity.startTime),
    });
  }

  for (const stay of entry.lodging) {
    const zone = resolveZone(stay.timezone, tripTimezone);
    rows.push({
      key: `LODGING:${stay.id}`,
      kind: 'LODGING',
      id: stay.id,
      typeLabel: 'Stay',
      title: stay.name,
      when: describeWhen(stay.checkInDate, zone, true),
      sortMs: ms(stay.checkInDate),
    });
  }

  for (const item of entry.customItems) {
    const zone = resolveZone(item.timezone, tripTimezone);
    rows.push({
      key: `CUSTOM_ITEM:${item.id}`,
      kind: 'CUSTOM_ITEM',
      id: item.id,
      typeLabel: 'Item',
      title: item.name,
      when: describeWhen(item.startTime, zone, item.allDay),
      sortMs: ms(item.startTime),
    });
  }

  for (const meal of entry.foodLog) {
    rows.push({
      key: `FOOD_LOG:${meal.id}`,
      kind: 'FOOD_LOG',
      id: meal.id,
      typeLabel: 'Meal',
      title: meal.dish || meal.restaurantName,
      when: describeDay(meal.date),
      sortMs: ms(meal.date),
    });
  }

  for (const entryRow of entry.journal) {
    rows.push({
      key: `JOURNAL_ENTRY:${entryRow.id}`,
      kind: 'JOURNAL_ENTRY',
      id: entryRow.id,
      typeLabel: 'Journal',
      title: entryRow.title?.trim() || 'Journal entry',
      when: describeDay(entryRow.date),
      sortMs: ms(entryRow.date),
    });
  }

  for (const { leg, roles } of entry.transportation) {
    const label = TRANSPORT_LABEL[leg.type] ?? 'Transit';
    const leaves = roles.includes('start');
    const iso = leaves ? leg.scheduledStart : leg.scheduledEnd;
    // A departure is read on the clock of the place it leaves, an arrival on the place it reaches.
    const zone = resolveZone(leaves ? leg.startTimezone : leg.endTimezone, tripTimezone);
    rows.push({
      key: `TRANSPORTATION:${leg.id}`,
      kind: 'TRANSPORTATION',
      id: leg.id,
      typeLabel: 'Transport',
      title: roles.length === 2 ? label : `${label} ${leaves ? 'departs' : 'arrives'}`,
      when: describeWhen(iso, zone),
      sortMs: ms(iso),
    });
  }

  return rows.sort((a, b) => a.sortMs - b.sortMs || a.title.localeCompare(b.title));
}

export interface ThumbnailSource {
  uri: string;
  headers?: Record<string, string>;
}

/**
 * Where to load a photo's thumbnail from. A capture still waiting to upload is a file on the phone;
 * an uploaded photo is on the server, behind the sign-in (so the request carries the access token).
 * Null when there is nothing to show.
 */
export function photoThumbnailSource(
  photo: Pick<PhotoDto, 'pendingUri' | 'thumbnailPath' | 'localPath'>,
  server: { assetBase: string; accessToken: string } | null
): ThumbnailSource | null {
  if (photo.pendingUri) return { uri: photo.pendingUri };
  const path = photo.thumbnailPath || photo.localPath;
  if (!path || !server) return null;
  if (/^https?:\/\//i.test(path)) return null;
  const clean = path.startsWith('/') ? path : `/${path}`;
  const withUploads = clean.startsWith('/uploads/') ? clean : `/uploads${clean}`;
  return { uri: `${server.assetBase}${withUploads}`, headers: { Authorization: `Bearer ${server.accessToken}` } };
}
