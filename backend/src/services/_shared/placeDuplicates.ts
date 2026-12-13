/**
 * The one rule for "is this the same place already on the trip", shared by the Google Maps
 * import preview, its commit and the pasted-link check, so they can never disagree.
 *
 * Two places are the same when
 *  - they carry the same Google place id, or
 *  - they have the same name and their coordinates are close together (a chain's other
 *    branches share the name but not the spot).
 * When either side has no coordinates the same name still counts, unless both sides have a
 * Maps link or an address that can be compared and those differ. The same Maps link is always
 * the same place, and so is the same name at the same address.
 *
 * `definiteOnly` drops that last, name-only guess. A commit that is about to look up a place's
 * coordinates uses it first, so two rows named alike are not merged before the lookup can tell
 * them apart, and applies the full rule after.
 */

/** Same name within this distance (metres) is the same place. */
export const DUPLICATE_DISTANCE_METERS = 150;

export interface PlaceIdentity {
  name: string;
  googlePlaceId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  googleMapsUrl?: string | null;
}

const normalizeText = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

function hasCoordinates(p: PlaceIdentity): p is PlaceIdentity & { latitude: number; longitude: number } {
  return (
    typeof p.latitude === 'number' &&
    typeof p.longitude === 'number' &&
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude)
  );
}

/** Great-circle distance in metres. */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function normalizeLink(url: string): string {
  try {
    const parsed = new URL(url.trim());
    return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return normalizeText(url);
  }
}

export function isSamePlace(
  a: PlaceIdentity,
  b: PlaceIdentity,
  options: { definiteOnly?: boolean } = {}
): boolean {
  if (a.googlePlaceId && b.googlePlaceId) {
    // Two different Google place ids are two different places, whatever they are called.
    return a.googlePlaceId === b.googlePlaceId;
  }

  if (a.googleMapsUrl?.trim() && b.googleMapsUrl?.trim() && normalizeLink(a.googleMapsUrl) === normalizeLink(b.googleMapsUrl)) {
    return true;
  }

  const nameA = normalizeText(a.name);
  if (!nameA || nameA !== normalizeText(b.name)) return false;

  if (hasCoordinates(a) && hasCoordinates(b)) {
    return distanceMeters(a.latitude, a.longitude, b.latitude, b.longitude) <= DUPLICATE_DISTANCE_METERS;
  }

  const comparisons: boolean[] = [];
  if (a.googleMapsUrl?.trim() && b.googleMapsUrl?.trim()) {
    comparisons.push(false); // equal links returned above, so these differ
  }
  if (a.address?.trim() && b.address?.trim()) {
    comparisons.push(normalizeText(a.address) === normalizeText(b.address));
  }
  if (options.definiteOnly) return comparisons.some(Boolean);
  return comparisons.length === 0 || comparisons.some(Boolean);
}

/** The first of `known` that `candidate` repeats, or undefined. */
export function findSamePlace<T extends PlaceIdentity>(
  candidate: PlaceIdentity,
  known: readonly T[],
  options: { definiteOnly?: boolean } = {}
): T | undefined {
  return known.find((place) => isSamePlace(candidate, place, options));
}
