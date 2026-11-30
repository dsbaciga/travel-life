import prisma from '../config/database';
import { verifyTripAccessWithPermission } from './_shared/tripAccess';
import {
  CITY_PLACE_PHOTO_PREVIEW_COUNT,
  type TripCitiesResponse,
  type TripCityGroup,
  type TripCityPlace,
  type TripCityTransportation,
} from '../types/tripCities.types';

/**
 * A trip "by city": its places grouped by the city they sit in (`Location.city` +
 * `Location.countryCode`), and for each place the items that point at it (activities, lodgings,
 * custom items, food log entries, journal entries, transport start/end, photos).
 *
 * Places nothing points at are still returned, flagged `saved`. Places whose city is unknown go
 * into one group with `city: null`, always last. Cities are ordered by the earliest dated item
 * they hold, so the list reads like the trip did.
 */

type Dateish = Date | string | null | undefined;
type Num = number | { toNumber(): number } | null | undefined;

/** The rows `buildTripCities` groups. Dates may be Date objects (Prisma) or ISO strings. */
export interface TripCitiesInput {
  locations: Array<{
    id: number;
    parentId: number | null;
    name: string;
    address: string | null;
    city: string | null;
    countryCode: string | null;
    latitude: Num;
    longitude: Num;
    categoryId: number | null;
    isFavorite: boolean;
    excludeFromMap: boolean;
  }>;
  activities: Array<{
    id: number;
    locationId: number | null;
    name: string;
    category: string | null;
    allDay: boolean;
    startTime: Dateish;
    endTime: Dateish;
    timezone: string | null;
  }>;
  lodgings: Array<{
    id: number;
    locationId: number | null;
    name: string;
    type: string;
    checkInDate: Dateish;
    checkOutDate: Dateish;
    timezone: string | null;
  }>;
  customItems: Array<{
    id: number;
    locationId: number | null;
    name: string;
    typeId: number | null;
    allDay: boolean;
    startTime: Dateish;
    endTime: Dateish;
    timezone: string | null;
  }>;
  foodLogEntries: Array<{
    id: number;
    locationId: number | null;
    restaurantName: string;
    dish: string;
    rating: number;
    activityId: number | null;
    /** The meal's own day (a `@db.Date`, UTC midnight). */
    date: Dateish;
    /** Start of the linked activity, the fallback for ordering when the meal has no day. */
    activityStartTime?: Dateish;
    createdAt: Dateish;
  }>;
  journalEntries: Array<{
    id: number;
    locationId: number | null;
    title: string | null;
    date: Dateish;
    entryType: string;
    mood: string | null;
  }>;
  transportation: Array<{
    id: number;
    type: string;
    startLocationId: number | null;
    endLocationId: number | null;
    startLocationText: string | null;
    endLocationText: string | null;
    scheduledStart: Dateish;
    scheduledEnd: Dateish;
    startTimezone: string | null;
    endTimezone: string | null;
    status: string;
  }>;
  photos: Array<{ id: number; locationId: number | null; takenAt: Dateish }>;
}

/** Sorts after any ISO date string, so undated items go last. */
const LAST = String.fromCharCode(0xffff);

const toMillis = (value: Dateish): number | null => {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
};
const toIso = (value: Dateish): string | null => {
  const ms = toMillis(value);
  return ms === null ? null : new Date(ms).toISOString();
};
const toDay = (value: Dateish): string | null => toIso(value)?.slice(0, 10) ?? null;
const toNumber = (value: Num): number | null =>
  value == null ? null : typeof value === 'number' ? value : value.toNumber();

/** Group key: country plus case-insensitive city; the unknown-city group is one key for all. */
function groupKey(city: string | null, countryCode: string | null): string {
  return city === null ? '|' : `${countryCode ?? ''}|${city.toLowerCase()}`;
}

function earliest(current: number | null, candidate: number | null): number | null {
  if (candidate === null) return current;
  return current === null || candidate < current ? candidate : current;
}

/** Pure grouping step (no I/O). Exported for tests. */
export function buildTripCities(input: TripCitiesInput): TripCitiesResponse {
  const places = new Map<number, TripCityPlace & { firstMs: number | null }>();
  for (const location of input.locations) {
    places.set(location.id, {
      place: {
        id: location.id,
        parentId: location.parentId,
        name: location.name,
        address: location.address,
        city: location.city,
        countryCode: location.countryCode,
        latitude: toNumber(location.latitude),
        longitude: toNumber(location.longitude),
        categoryId: location.categoryId,
        isFavorite: location.isFavorite,
        excludeFromMap: location.excludeFromMap,
      },
      saved: true,
      firstDate: null,
      firstMs: null,
      activities: [],
      lodgings: [],
      customItems: [],
      foodLogEntries: [],
      journalEntries: [],
      transportation: [],
      photoCount: 0,
      photoIds: [],
    });
  }

  const at = (locationId: number | null) => (locationId === null ? undefined : places.get(locationId));

  for (const a of input.activities) {
    const entry = at(a.locationId);
    if (!entry) continue;
    entry.activities.push({
      id: a.id,
      name: a.name,
      category: a.category,
      allDay: a.allDay,
      startTime: toIso(a.startTime),
      endTime: toIso(a.endTime),
      timezone: a.timezone,
    });
    entry.firstMs = earliest(entry.firstMs, toMillis(a.startTime));
  }

  for (const l of input.lodgings) {
    const entry = at(l.locationId);
    if (!entry) continue;
    entry.lodgings.push({
      id: l.id,
      name: l.name,
      type: l.type,
      checkInDate: toIso(l.checkInDate) ?? '',
      checkOutDate: toIso(l.checkOutDate) ?? '',
      timezone: l.timezone,
    });
    entry.firstMs = earliest(entry.firstMs, toMillis(l.checkInDate));
  }

  for (const c of input.customItems) {
    const entry = at(c.locationId);
    if (!entry) continue;
    entry.customItems.push({
      id: c.id,
      name: c.name,
      typeId: c.typeId,
      allDay: c.allDay,
      startTime: toIso(c.startTime),
      endTime: toIso(c.endTime),
      timezone: c.timezone,
    });
    entry.firstMs = earliest(entry.firstMs, toMillis(c.startTime));
  }

  // A dated meal counts toward the timeline like any item; an undated one falls back to its
  // linked activity's start. When logged (`createdAt`) is never used: it says nothing about
  // when the meal happened.
  for (const f of input.foodLogEntries) {
    const entry = at(f.locationId);
    if (!entry) continue;
    entry.foodLogEntries.push({
      id: f.id,
      restaurantName: f.restaurantName,
      dish: f.dish,
      rating: f.rating,
      activityId: f.activityId,
      date: toDay(f.date),
      createdAt: toIso(f.createdAt) ?? '',
    });
    entry.firstMs = earliest(entry.firstMs, toMillis(f.date) ?? toMillis(f.activityStartTime));
  }

  for (const j of input.journalEntries) {
    const entry = at(j.locationId);
    if (!entry) continue;
    entry.journalEntries.push({
      id: j.id,
      title: j.title,
      date: toDay(j.date),
      entryType: j.entryType,
      mood: j.mood,
    });
    entry.firstMs = earliest(entry.firstMs, toMillis(j.date));
  }

  for (const t of input.transportation) {
    const roles = new Map<number, Array<'start' | 'end'>>();
    if (t.startLocationId !== null) roles.set(t.startLocationId, ['start']);
    if (t.endLocationId !== null) {
      roles.set(t.endLocationId, [...(roles.get(t.endLocationId) ?? []), 'end']);
    }
    for (const [locationId, placeRoles] of roles) {
      const entry = places.get(locationId);
      if (!entry) continue;
      const item: TripCityTransportation = {
        id: t.id,
        type: t.type,
        roles: placeRoles,
        startLocationText: t.startLocationText,
        endLocationText: t.endLocationText,
        scheduledStart: toIso(t.scheduledStart),
        scheduledEnd: toIso(t.scheduledEnd),
        startTimezone: t.startTimezone,
        endTimezone: t.endTimezone,
        status: t.status,
      };
      entry.transportation.push(item);
      // The journey is "at" this place when it leaves (start) or arrives (end).
      entry.firstMs = earliest(entry.firstMs, toMillis(placeRoles.includes('start') ? t.scheduledStart : t.scheduledEnd));
    }
  }

  // Photos oldest first, so the thumbnails are the first ones taken at the place.
  const photos = [...input.photos].sort(
    (a, b) => (toMillis(a.takenAt) ?? Infinity) - (toMillis(b.takenAt) ?? Infinity) || a.id - b.id
  );
  for (const p of photos) {
    const entry = at(p.locationId);
    if (!entry) continue;
    entry.photoCount += 1;
    if (entry.photoIds.length < CITY_PLACE_PHOTO_PREVIEW_COUNT) entry.photoIds.push(p.id);
    entry.firstMs = earliest(entry.firstMs, toMillis(p.takenAt));
  }

  // Finish each place, then group.
  const groups = new Map<string, TripCityGroup & { firstMs: number | null }>();
  for (const entry of places.values()) {
    const itemCount =
      entry.activities.length +
      entry.lodgings.length +
      entry.customItems.length +
      entry.foodLogEntries.length +
      entry.journalEntries.length +
      entry.transportation.length;
    entry.saved = itemCount === 0 && entry.photoCount === 0;
    entry.firstDate = entry.firstMs === null ? null : new Date(entry.firstMs).toISOString();

    const byStart = <T extends { startTime: string | null }>(a: T, b: T) =>
      (a.startTime ?? LAST).localeCompare(b.startTime ?? LAST);
    entry.activities.sort(byStart);
    entry.customItems.sort(byStart);
    entry.lodgings.sort((a, b) => a.checkInDate.localeCompare(b.checkInDate));
    entry.transportation.sort((a, b) => (a.scheduledStart ?? LAST).localeCompare(b.scheduledStart ?? LAST));
    entry.journalEntries.sort((a, b) => (a.date ?? LAST).localeCompare(b.date ?? LAST));

    const city = entry.place.city;
    const countryCode = city === null ? null : entry.place.countryCode;
    const key = groupKey(city, countryCode);
    let group = groups.get(key);
    if (!group) {
      group = { key, city, countryCode, firstDate: null, firstMs: null, itemCount: 0, photoCount: 0, places: [] };
      groups.set(key, group);
    }
    group.places.push(entry);
    group.itemCount += itemCount;
    group.photoCount += entry.photoCount;
    group.firstMs = earliest(group.firstMs, entry.firstMs);
  }

  const cities = [...groups.values()];
  for (const group of cities) {
    group.firstDate = group.firstMs === null ? null : new Date(group.firstMs).toISOString();
    group.places.sort((a, b) => {
      if (a.saved !== b.saved) return a.saved ? 1 : -1;
      const byDate = (toMillis(a.firstDate) ?? Infinity) - (toMillis(b.firstDate) ?? Infinity);
      return byDate !== 0 && !Number.isNaN(byDate) ? byDate : a.place.name.localeCompare(b.place.name);
    });
  }

  cities.sort((a, b) => {
    if ((a.city === null) !== (b.city === null)) return a.city === null ? 1 : -1;
    const aMs = a.firstMs;
    const bMs = b.firstMs;
    if (aMs !== null && bMs !== null && aMs !== bMs) return aMs - bMs;
    if ((aMs === null) !== (bMs === null)) return aMs === null ? 1 : -1;
    return (a.city ?? '').localeCompare(b.city ?? '') || a.key.localeCompare(b.key);
  });

  return {
    cities: cities.map(({ firstMs: _firstMs, places: groupPlaces, ...group }) => ({
      ...group,
      // The places carry a working `firstMs` (see above); drop it from the response.
      places: (groupPlaces as Array<TripCityPlace & { firstMs?: number | null }>).map(
        ({ firstMs: _placeMs, ...place }) => place
      ),
    })),
  };
}

class TripCitiesService {
  /** The trip's places grouped by city, with the items at each (view access is enough). */
  async getTripCities(userId: number, tripId: number): Promise<TripCitiesResponse> {
    await verifyTripAccessWithPermission(userId, tripId, 'view');

    const [locations, activities, lodgings, customItems, foodLogEntries, journalEntries, transportation, photos] =
      await Promise.all([
        prisma.location.findMany({
          where: { tripId },
          select: {
            id: true,
            parentId: true,
            name: true,
            address: true,
            city: true,
            countryCode: true,
            latitude: true,
            longitude: true,
            categoryId: true,
            isFavorite: true,
            excludeFromMap: true,
          },
          orderBy: { id: 'asc' },
        }),
        prisma.activity.findMany({
          where: { tripId, locationId: { not: null } },
          select: {
            id: true,
            locationId: true,
            name: true,
            category: true,
            allDay: true,
            startTime: true,
            endTime: true,
            timezone: true,
          },
        }),
        prisma.lodging.findMany({
          where: { tripId, locationId: { not: null } },
          select: {
            id: true,
            locationId: true,
            name: true,
            type: true,
            checkInDate: true,
            checkOutDate: true,
            timezone: true,
          },
        }),
        prisma.customItem.findMany({
          where: { tripId, locationId: { not: null } },
          select: {
            id: true,
            locationId: true,
            name: true,
            typeId: true,
            allDay: true,
            startTime: true,
            endTime: true,
            timezone: true,
          },
        }),
        prisma.foodLogEntry.findMany({
          where: { tripId, locationId: { not: null } },
          select: {
            id: true,
            locationId: true,
            restaurantName: true,
            dish: true,
            rating: true,
            activityId: true,
            date: true,
            createdAt: true,
            activity: { select: { startTime: true } },
          },
        }),
        prisma.journalEntry.findMany({
          where: { tripId, locationId: { not: null } },
          select: { id: true, locationId: true, title: true, date: true, entryType: true, mood: true },
        }),
        prisma.transportation.findMany({
          where: { tripId, OR: [{ startLocationId: { not: null } }, { endLocationId: { not: null } }] },
          select: {
            id: true,
            type: true,
            startLocationId: true,
            endLocationId: true,
            startLocationText: true,
            endLocationText: true,
            scheduledStart: true,
            scheduledEnd: true,
            startTimezone: true,
            endTimezone: true,
            status: true,
          },
        }),
        prisma.photo.findMany({
          where: { tripId, locationId: { not: null } },
          select: { id: true, locationId: true, takenAt: true },
        }),
      ]);

    return buildTripCities({
      locations,
      activities,
      lodgings,
      customItems,
      foodLogEntries: foodLogEntries.map(({ activity, ...entry }) => ({
        ...entry,
        activityStartTime: activity?.startTime ?? null,
      })),
      journalEntries,
      transportation,
      photos,
    });
  }
}

export default new TripCitiesService();
