import L from 'leaflet';

/** The brand pin: gold with a dark outline, so it holds up on light and dark tiles. */
const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="38" viewBox="0 0 28 38">' +
  '<path d="M14 1.5C7 1.5 1.5 7 1.5 13.9 1.5 23 14 36.5 14 36.5S26.5 23 26.5 13.9C26.5 7 21 1.5 14 1.5Z" fill="#fbbf24" stroke="#151820" stroke-width="1.75"/>' +
  '<circle cx="14" cy="13.8" r="4.6" fill="#151820"/></svg>';
const PIN_URL = `data:image/svg+xml,${encodeURIComponent(PIN_SVG)}`;

const PIN_OPTIONS: L.IconOptions & { iconUrl: string } = {
  iconUrl: PIN_URL,
  iconSize: [28, 38],
  iconAnchor: [14, 37],
  popupAnchor: [0, -34],
};

/**
 * Leaflet's own default marker images do not resolve under a bundler, so every
 * marker without an icon of its own gets the brand pin instead.
 * This must be called once at app initialization or before using Leaflet maps
 */
export function setupLeafletIcons() {
  delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
  L.Icon.Default.mergeOptions({ ...PIN_OPTIONS, iconRetinaUrl: PIN_URL, shadowUrl: '' });
}

// Also export a pre-configured default icon for custom use
export const DefaultIcon = L.icon(PIN_OPTIONS);

// Set up icons immediately on import
setupLeafletIcons();
L.Marker.prototype.options.icon = DefaultIcon;

interface Coordinates {
  latitude: number | string | null;
  longitude: number | string | null;
}

/**
 * Calculate the center point of a collection of coordinates
 * @param locations - Array of objects with latitude and longitude properties
 * @returns Object with lat and lng, or default center if no valid coordinates
 */
export function calculateMapCenter<T extends Coordinates>(
  locations: T[]
): { lat: number; lng: number } {
  const validLocations = locations.filter(
    (loc) => loc.latitude != null && loc.longitude != null
  );

  if (validLocations.length === 0) {
    // Default to center of world if no valid locations
    return { lat: 0, lng: 0 };
  }

  const lat =
    validLocations.reduce((sum, loc) => sum + Number(loc.latitude), 0) /
    validLocations.length;
  const lng =
    validLocations.reduce((sum, loc) => sum + Number(loc.longitude), 0) /
    validLocations.length;

  return { lat, lng };
}

/**
 * Filter locations to only those with valid coordinates
 * @param locations - Array of objects with latitude and longitude properties
 * @returns Filtered array with only valid coordinates
 */
export function filterValidCoordinates<T extends Coordinates>(
  locations: T[]
): T[] {
  return locations.filter(
    (loc) => loc.latitude != null && loc.longitude != null
  );
}

/**
 * Filter locations down to those that should actually appear on a trip map:
 * valid coordinates AND not explicitly excluded via `excludeFromMap`.
 *
 * Excluded locations (e.g. a far-off home/origin) are dropped entirely so they
 * neither draw a marker nor stretch the auto-fit bounds/zoom to span the world.
 * The flag is optional so callers passing plain coordinate objects (photos,
 * transportation endpoints) are unaffected.
 *
 * @param locations - Array of objects with latitude/longitude and optional excludeFromMap
 * @returns Filtered array containing only map-visible locations
 */
export function filterMapVisibleLocations<
  T extends Coordinates & { excludeFromMap?: boolean }
>(locations: T[]): T[] {
  return filterValidCoordinates(locations).filter((loc) => !loc.excludeFromMap);
}

/**
 * Calculate appropriate zoom level based on the spread of locations
 * @param locations - Array of objects with latitude and longitude properties
 * @returns Suggested zoom level (1-18)
 */
export function calculateZoomLevel<T extends Coordinates>(
  locations: T[]
): number {
  const validLocations = filterValidCoordinates(locations);

  if (validLocations.length === 0) return 2;
  if (validLocations.length === 1) return 13;

  const lats = validLocations.map((loc) => Number(loc.latitude));
  const lngs = validLocations.map((loc) => Number(loc.longitude));

  const latSpread = Math.max(...lats) - Math.min(...lats);
  const lngSpread = Math.max(...lngs) - Math.min(...lngs);
  const maxSpread = Math.max(latSpread, lngSpread);

  // Rough zoom level calculation based on coordinate spread
  if (maxSpread > 100) return 2;
  if (maxSpread > 50) return 3;
  if (maxSpread > 20) return 4;
  if (maxSpread > 10) return 5;
  if (maxSpread > 5) return 6;
  if (maxSpread > 2) return 7;
  if (maxSpread > 1) return 8;
  if (maxSpread > 0.5) return 10;
  if (maxSpread > 0.1) return 12;
  return 13;
}

export { L };

