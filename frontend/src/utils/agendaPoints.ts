import type { Location } from '../types/location';

/** Map coordinates and the lookups that give an item a pin. Shared by the day agenda and the Chronicle. */

export interface AgendaPoint {
  latitude: number;
  longitude: number;
}

export interface LocationLink {
  sourceType: string;
  sourceId: number;
  targetId: number;
}

export function toPoint(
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

export function titleCase(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Builds the lookup that gives an activity, transport leg or stay a pin.
 * The entity's own place (locationId FK) wins; loose location links are only a fallback.
 */
export function createLinkedPointResolver(
  locations: Location[],
  locationLinks: LocationLink[]
): (
  sourceType: string,
  sourceId: number,
  ownLocationId: number | null | undefined
) => AgendaPoint | null {
  const locationById = new Map(locations.map((location) => [location.id, location]));
  return (sourceType, sourceId, ownLocationId) => {
    const own = ownLocationId != null ? toPoint(locationById.get(ownLocationId)) : null;
    if (own) return own;
    for (const link of locationLinks) {
      if (link.sourceType !== sourceType || link.sourceId !== sourceId) continue;
      const point = toPoint(locationById.get(link.targetId));
      if (point) return point;
    }
    return null;
  };
}
