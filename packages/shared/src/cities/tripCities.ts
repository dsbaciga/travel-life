/**
 * A trip "by city": its places grouped by the city they sit in, with the items that point at
 * each place. Pure, so the phone can compute it offline from its mirror with the same rules the
 * server uses for `GET /api/trips/:tripId/cities` (`backend/src/services/tripCities.service.ts`).
 *
 * Rules (keep both in step):
 * - Places with the same country and city (case-insensitive) share a group. A place with no city
 *   goes in the "Other" group (`city: null`), which is always last.
 * - Groups are ordered by the earliest dated item they hold: activity start, stay check-in,
 *   custom item start, meal day (else its linked activity's start), journal day, transport
 *   departure (the place it leaves) or arrival (the place it reaches), photo taken time.
 *   Groups with nothing dated come after the dated ones, by name.
 * - Inside a group, places with items come first (by their first date), then saved places.
 * - A place is "saved" when no item and no photo points at it.
 *
 * Timezones: ordering uses instants and date-only days, never a zone, so nothing here falls back
 * to UTC for display. Callers format dates with the item's or trip's zone.
 */
import type {
  ActivityDto,
  CustomItemDto,
  FoodLogDto,
  JournalEntryDto,
  LocationDto,
  LodgingDto,
  PhotoDto,
  TransportationDto,
} from '../types/entities';

/** Photos kept per place for thumbnails. */
export const CITY_PLACE_PHOTO_PREVIEW_COUNT = 4;

export interface TripCitiesInput {
  locations: readonly LocationDto[];
  activities: readonly ActivityDto[];
  lodging: readonly LodgingDto[];
  customItems: readonly CustomItemDto[];
  foodLog: readonly FoodLogDto[];
  journal: readonly JournalEntryDto[];
  transportation: readonly TransportationDto[];
  photos: readonly PhotoDto[];
}

/** A transport leg at a place, and which end(s) of the journey are there. */
export interface CityTransport {
  leg: TransportationDto;
  roles: ReadonlyArray<'start' | 'end'>;
}

export interface CityPlace {
  place: LocationDto;
  /** No item and no photo points at the place. */
  saved: boolean;
  /** Earliest dated item at the place (ISO), or null. */
  firstDate: string | null;
  activities: ActivityDto[];
  lodging: LodgingDto[];
  customItems: CustomItemDto[];
  foodLog: FoodLogDto[];
  journal: JournalEntryDto[];
  transportation: CityTransport[];
  photoCount: number;
  /** The first photos taken at the place (oldest first), for thumbnails. */
  photos: PhotoDto[];
}

export interface CityGroup {
  /** Stable key: `<countryCode or "">|<lower-case city>`; `|` for the unknown-city group. */
  key: string;
  /** Null for the "Other" group. */
  city: string | null;
  countryCode: string | null;
  firstDate: string | null;
  /** Items in the group (everything but the places themselves and photos). */
  itemCount: number;
  photoCount: number;
  places: CityPlace[];
}

const LAST = String.fromCharCode(0xffff);

const toMillis = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
};

const earliest = (current: number | null, candidate: number | null): number | null =>
  candidate === null ? current : current === null || candidate < current ? candidate : current;

const cleanCity = (city: string | null | undefined): string | null => {
  const trimmed = typeof city === 'string' ? city.trim().replace(/\s+/g, ' ') : '';
  return trimmed === '' ? null : trimmed;
};

const cleanCountry = (code: string | null | undefined): string | null => {
  const trimmed = typeof code === 'string' ? code.trim().toUpperCase() : '';
  return trimmed === '' ? null : trimmed;
};

/** Group key for a place. */
export function cityGroupKey(city: string | null | undefined, countryCode: string | null | undefined): string {
  const name = cleanCity(city);
  return name === null ? '|' : `${cleanCountry(countryCode) ?? ''}|${name.toLowerCase()}`;
}

/** `name · city` for a row or picker option; just the name when the city is unknown. */
export function placeLabel(place: { name: string; city?: string | null }): string {
  const city = cleanCity(place.city);
  return city ? `${place.name} · ${city}` : place.name;
}

type WorkingPlace = CityPlace & { firstMs: number | null };

export function groupTripByCity(input: TripCitiesInput): CityGroup[] {
  const places = new Map<string, WorkingPlace>();
  for (const place of input.locations) {
    places.set(String(place.id), {
      place,
      saved: true,
      firstDate: null,
      firstMs: null,
      activities: [],
      lodging: [],
      customItems: [],
      foodLog: [],
      journal: [],
      transportation: [],
      photoCount: 0,
      photos: [],
    });
  }
  const at = (locationId: unknown): WorkingPlace | undefined =>
    locationId === null || locationId === undefined ? undefined : places.get(String(locationId));

  for (const activity of input.activities) {
    const entry = at(activity.locationId);
    if (!entry) continue;
    entry.activities.push(activity);
    entry.firstMs = earliest(entry.firstMs, toMillis(activity.startTime));
  }
  for (const stay of input.lodging) {
    const entry = at(stay.locationId);
    if (!entry) continue;
    entry.lodging.push(stay);
    entry.firstMs = earliest(entry.firstMs, toMillis(stay.checkInDate));
  }
  for (const item of input.customItems) {
    const entry = at(item.locationId);
    if (!entry) continue;
    entry.customItems.push(item);
    entry.firstMs = earliest(entry.firstMs, toMillis(item.startTime));
  }

  // A dated meal counts like any item; an undated one falls back to its linked activity's start.
  // When it was logged says nothing about when the meal happened, so it is never used.
  const activityStart = new Map(input.activities.map((a) => [String(a.id), toMillis(a.startTime)]));
  for (const meal of input.foodLog) {
    const entry = at(meal.locationId);
    if (!entry) continue;
    entry.foodLog.push(meal);
    const linked = meal.activityId === null || meal.activityId === undefined ? null : (activityStart.get(String(meal.activityId)) ?? null);
    entry.firstMs = earliest(entry.firstMs, toMillis(meal.date) ?? linked);
  }
  for (const entryRow of input.journal) {
    const entry = at(entryRow.locationId);
    if (!entry) continue;
    entry.journal.push(entryRow);
    entry.firstMs = earliest(entry.firstMs, toMillis(entryRow.date));
  }

  for (const leg of input.transportation) {
    const roles = new Map<string, Array<'start' | 'end'>>();
    if (leg.startLocationId !== null && leg.startLocationId !== undefined) {
      roles.set(String(leg.startLocationId), ['start']);
    }
    if (leg.endLocationId !== null && leg.endLocationId !== undefined) {
      const key = String(leg.endLocationId);
      roles.set(key, [...(roles.get(key) ?? []), 'end']);
    }
    for (const [key, placeRoles] of roles) {
      const entry = places.get(key);
      if (!entry) continue;
      entry.transportation.push({ leg, roles: placeRoles });
      // The journey is "at" a place when it leaves it (start) or reaches it (end).
      entry.firstMs = earliest(
        entry.firstMs,
        toMillis(placeRoles.includes('start') ? leg.scheduledStart : leg.scheduledEnd)
      );
    }
  }

  // Oldest first, so the thumbnails are the first ones taken at the place.
  const photos = [...input.photos].sort(
    (a, b) =>
      (toMillis(a.takenAt) ?? Infinity) - (toMillis(b.takenAt) ?? Infinity) ||
      String(a.id).localeCompare(String(b.id))
  );
  for (const photo of photos) {
    const entry = at(photo.locationId);
    if (!entry) continue;
    entry.photoCount += 1;
    if (entry.photos.length < CITY_PLACE_PHOTO_PREVIEW_COUNT) entry.photos.push(photo);
    entry.firstMs = earliest(entry.firstMs, toMillis(photo.takenAt));
  }

  const groups = new Map<string, CityGroup & { firstMs: number | null }>();
  for (const entry of places.values()) {
    const itemCount =
      entry.activities.length +
      entry.lodging.length +
      entry.customItems.length +
      entry.foodLog.length +
      entry.journal.length +
      entry.transportation.length;
    entry.saved = itemCount === 0 && entry.photoCount === 0;
    entry.firstDate = entry.firstMs === null ? null : new Date(entry.firstMs).toISOString();

    const byStart = <T extends { startTime: string | null }>(a: T, b: T) =>
      (a.startTime ?? LAST).localeCompare(b.startTime ?? LAST);
    entry.activities.sort(byStart);
    entry.customItems.sort(byStart);
    entry.lodging.sort((a, b) => (a.checkInDate ?? LAST).localeCompare(b.checkInDate ?? LAST));
    entry.foodLog.sort((a, b) => (a.date ?? LAST).localeCompare(b.date ?? LAST));
    entry.transportation.sort((a, b) => (a.leg.scheduledStart ?? LAST).localeCompare(b.leg.scheduledStart ?? LAST));
    entry.journal.sort((a, b) => (a.date ?? LAST).localeCompare(b.date ?? LAST));

    const city = cleanCity(entry.place.city);
    const countryCode = city === null ? null : cleanCountry(entry.place.countryCode);
    const key = cityGroupKey(city, countryCode);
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

  const list = [...groups.values()];
  for (const group of list) {
    group.firstDate = group.firstMs === null ? null : new Date(group.firstMs).toISOString();
    (group.places as WorkingPlace[]).sort((a, b) => {
      if (a.saved !== b.saved) return a.saved ? 1 : -1;
      if (a.firstMs !== null && b.firstMs !== null && a.firstMs !== b.firstMs) return a.firstMs - b.firstMs;
      if ((a.firstMs === null) !== (b.firstMs === null)) return a.firstMs === null ? 1 : -1;
      return a.place.name.localeCompare(b.place.name);
    });
  }
  list.sort((a, b) => {
    if ((a.city === null) !== (b.city === null)) return a.city === null ? 1 : -1;
    if (a.firstMs !== null && b.firstMs !== null && a.firstMs !== b.firstMs) return a.firstMs - b.firstMs;
    if ((a.firstMs === null) !== (b.firstMs === null)) return a.firstMs === null ? 1 : -1;
    return (a.city ?? '').localeCompare(b.city ?? '') || a.key.localeCompare(b.key);
  });

  return list.map(({ firstMs: _group, places: groupPlaces, ...group }) => ({
    ...group,
    places: (groupPlaces as WorkingPlace[]).map(({ firstMs: _place, ...place }) => place),
  }));
}
