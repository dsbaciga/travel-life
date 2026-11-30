/**
 * Places: choosing one for an item, and making a new one offline.
 *
 * Every item (activity, stay, custom item, meal, journal entry, photo, transport start and end)
 * has one place, picked from the trip's places or created on the spot. Pure: rows in, view
 * models out, so it runs in Node tests.
 */

import type { EntityId, LocationDto } from '@travel-life/shared';
import { deriveCityFromAddress, normalizeCity, placeLabel, resolveCountryCodeFromName } from '@travel-life/shared';

export { placeLabel };

/** Longest place name the server accepts. */
export const PLACE_NAME_MAX = 500;

const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** The place with this id, or null (an id from a place that was deleted resolves to nothing). */
export function findPlace<T extends { id: EntityId }>(places: readonly T[], id: EntityId | null | undefined): T | null {
  if (id === null || id === undefined) return null;
  return places.find((place) => String(place.id) === String(id)) ?? null;
}

/** `name · city` for the place with this id, or null when the item has no place. */
export function placeLabelFor(
  places: readonly Pick<LocationDto, 'id' | 'name' | 'city'>[],
  id: EntityId | null | undefined
): string | null {
  const place = findPlace(places, id);
  return place ? placeLabel(place) : null;
}

/** The second line of a picker row: the address, else nothing (the city is on the first line). */
export function placeDetail(place: Pick<LocationDto, 'address'>): string | null {
  const address = place.address?.trim();
  return address ? address : null;
}

/**
 * The trip's places matching a search, best first: names that start with the text, then names,
 * cities and addresses that contain it. With no text, every place by city then name.
 */
export function searchPlaces<T extends Pick<LocationDto, 'name' | 'city' | 'address'>>(
  places: readonly T[],
  query: string
): T[] {
  const needle = fold(query);
  const byCityThenName = (a: T, b: T) =>
    fold(a.city ?? '￿').localeCompare(fold(b.city ?? '￿')) || a.name.localeCompare(b.name);
  if (needle === '') return [...places].sort(byCityThenName);

  const ranked: { place: T; rank: number }[] = [];
  for (const place of places) {
    const name = fold(place.name);
    let rank = -1;
    if (name.startsWith(needle)) rank = 0;
    else if (name.includes(needle)) rank = 1;
    else if (fold(place.city ?? '').includes(needle)) rank = 2;
    else if (fold(place.address ?? '').includes(needle)) rank = 3;
    if (rank >= 0) ranked.push({ place, rank });
  }
  return ranked.sort((a, b) => a.rank - b.rank || byCityThenName(a.place, b.place)).map((r) => r.place);
}

/** The distinct cities already on the trip, most used first, for one-tap city entry. */
export function tripCityNames(places: readonly Pick<LocationDto, 'city'>[]): string[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const place of places) {
    const city = normalizeCity(place.city);
    if (!city) continue;
    const key = fold(city);
    const seen = counts.get(key);
    if (seen) seen.count += 1;
    else counts.set(key, { name: city, count: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .map((entry) => entry.name);
}

export interface NewPlaceDraft {
  name: string;
  address?: string | null;
  /** Typed by the traveller or filled from a search result; blank means "work it out". */
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export type NewPlaceResult =
  | { ok: true; input: Omit<LocationDto, 'id' | 'tripId'> }
  | { ok: false; errors: { name?: string } };

/**
 * The row for a place made on the phone.
 *
 * The city is the one typed, else the one in the address text (the same parser the server uses, so
 * the place already sits in the right city before it ever syncs). A city spelled differently from
 * one the trip already has takes the trip's spelling, and a place with no country of its own takes
 * the country of the trip's place in the same city, so it joins that group rather than a second
 * "Paris" with no country.
 */
export function buildNewPlace(
  draft: NewPlaceDraft,
  existing: readonly Pick<LocationDto, 'city' | 'countryCode'>[] = []
): NewPlaceResult {
  const name = draft.name.trim();
  if (name === '') return { ok: false, errors: { name: 'Add a name for this place.' } };
  if (name.length > PLACE_NAME_MAX) {
    return { ok: false, errors: { name: `Keep the name under ${PLACE_NAME_MAX} characters.` } };
  }

  const address = draft.address?.trim() ? draft.address.trim() : null;
  let city = normalizeCity(draft.city) ?? deriveCityFromAddress(address);

  // The country: the address's last segment when it names one, else the trip's place in this city.
  const lastSegment = address ? address.split(',').pop() : undefined;
  let countryCode: string | null = (lastSegment && resolveCountryCodeFromName(lastSegment)) || null;
  if (city) {
    const sameCity = existing.find((place) => place.city && fold(place.city) === fold(city as string));
    if (sameCity?.city) city = normalizeCity(sameCity.city);
    if (!countryCode && sameCity?.countryCode) countryCode = sameCity.countryCode;
  }

  return {
    ok: true,
    input: {
      parentId: null,
      name,
      address,
      city,
      countryCode,
      latitude: draft.latitude ?? null,
      longitude: draft.longitude ?? null,
      categoryId: null,
      visitDatetime: null,
      visitDurationMinutes: null,
      notes: null,
      isFavorite: false,
      openingHours: null,
      timezone: null,
    },
  };
}
