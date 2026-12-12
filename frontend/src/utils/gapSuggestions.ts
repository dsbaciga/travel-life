import type { FoodLogEntryWithTrip } from '../types/foodLog';
import type { SavedLink } from '../types/savedLink';
import type { TripCitiesResponse } from '../types/tripCities';
import { haversineKm } from './routePlanner';

export interface GapPoint {
  latitude: number;
  longitude: number;
}

/** The part of a free gap this feature reads. Structurally the same as `DayGap` in `utils/dayGaps`. */
export interface GapInput {
  afterKey: string;
  beforeKey: string;
  startIso: string;
  endIso: string;
  freeMinutes: number;
  near: GapPoint | null;
  /** The zone of the item the gap follows: where the gap is, for the item added into it. */
  timezone?: string | null;
}

/** Shortest gap worth suggesting something for. */
export const MIN_GAP_MINUTES = 60;
/** What an added idea is given to fill, at most. */
export const DEFAULT_VISIT_MINUTES = 60;

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** A gap gets suggestions only when it is long enough and has a known position. */
export function gapWantsSuggestions(gap: GapInput): boolean {
  return gap.freeMinutes >= MIN_GAP_MINUTES && gap.near !== null;
}

/** Start and end of an added item: the gap start, for an hour or the whole gap if it is shorter. */
export function visitWindow(gap: GapInput): { startTime: string; endTime: string } {
  const minutes = Math.min(DEFAULT_VISIT_MINUTES, Math.max(gap.freeMinutes, 1));
  return {
    startTime: gap.startIso,
    endTime: new Date(new Date(gap.startIso).getTime() + minutes * 60_000).toISOString(),
  };
}

export interface SavedPlaceIdea {
  id: number;
  name: string;
  distanceKm: number;
}

/** The trip's saved places that nothing points at, nearest to the gap first. */
export function nearestSavedPlaces(cities: TripCitiesResponse | undefined, near: GapPoint, max = 3): SavedPlaceIdea[] {
  const ideas: SavedPlaceIdea[] = [];
  for (const group of cities?.cities ?? []) {
    for (const entry of group.places) {
      const latitude = num(entry.place.latitude);
      const longitude = num(entry.place.longitude);
      if (!entry.saved || latitude === null || longitude === null) continue;
      ideas.push({
        id: entry.place.id,
        name: entry.place.name,
        distanceKm: haversineKm(near, { latitude, longitude }),
      });
    }
  }
  return ideas.sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name)).slice(0, max);
}

export interface CityRef {
  city: string;
  countryCode: string | null;
}

/** The city of the trip's place nearest the gap, among places that have one. */
export function cityNearGap(cities: TripCitiesResponse | undefined, near: GapPoint): CityRef | null {
  let best: { ref: CityRef; km: number } | null = null;
  for (const group of cities?.cities ?? []) {
    if (!group.city) continue;
    for (const entry of group.places) {
      const latitude = num(entry.place.latitude);
      const longitude = num(entry.place.longitude);
      if (latitude === null || longitude === null) continue;
      const km = haversineKm(near, { latitude, longitude });
      if (!best || km < best.km) best = { ref: { city: group.city, countryCode: group.countryCode }, km };
    }
  }
  return best?.ref ?? null;
}

export interface InboxLinkIdea {
  id: number;
  title: string;
  url: string;
}

/** Unassigned Inbox links that have a title, at most `max`. A link with no title is left out: its address says little. */
export function inboxLinkIdeas(links: readonly SavedLink[] | undefined, max = 3): InboxLinkIdea[] {
  return (links ?? [])
    .filter((link) => link.tripId === null && !!link.title?.trim())
    .slice(0, max)
    .map((link) => ({ id: link.id, title: (link.title as string).trim(), url: link.url }));
}

export interface MealIdea {
  id: number;
  restaurantName: string;
  dish: string;
  /** Set when the meal belongs to this trip, so the new item can point at the same place. */
  locationId: number | null;
}

/** Meals marked "order again" at a place in the same city, one per restaurant and dish. */
export function orderAgainMeals(
  entries: readonly FoodLogEntryWithTrip[] | undefined,
  city: CityRef | null,
  tripId: number,
  max = 3
): MealIdea[] {
  if (!city) return [];
  const seen = new Set<string>();
  const ideas: MealIdea[] = [];
  for (const entry of entries ?? []) {
    const place = entry.location;
    if (!entry.orderAgain || !place?.city) continue;
    if (place.city.trim().toLowerCase() !== city.city.trim().toLowerCase()) continue;
    if (city.countryCode && place.countryCode && city.countryCode !== place.countryCode) continue;
    const key = `${entry.restaurantName.toLowerCase()}|${entry.dish.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ideas.push({
      id: entry.id,
      restaurantName: entry.restaurantName,
      dish: entry.dish,
      locationId: entry.tripId === tripId ? entry.locationId : null,
    });
    if (ideas.length >= max) break;
  }
  return ideas;
}
