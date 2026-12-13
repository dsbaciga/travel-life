import axios from 'axios';

const ROUTES_API_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const HTTP_TIMEOUT_MS = 12_000;

export interface GoogleRouteCoordinates {
  latitude: number;
  longitude: number;
}

/** Google answered, but has no route for this pair of points. Says nothing about the key. */
export class GoogleNoRouteError extends Error {
  constructor() {
    super('Google Routes API returned no route');
    this.name = 'GoogleNoRouteError';
  }
}

export type InternalRouteProfile = 'driving-car' | 'cycling-regular' | 'foot-walking';

interface GoogleComputeRoutesResponse {
  routes?: Array<{
    distanceMeters?: number;
    duration?: string; // e.g. "1234s"
    polyline?: {
      encodedPolyline?: string;
    };
  }>;
}

function mapProfileToTravelMode(profile: InternalRouteProfile): 'DRIVE' | 'BICYCLE' | 'WALK' {
  switch (profile) {
    case 'cycling-regular':
      return 'BICYCLE';
    case 'foot-walking':
      return 'WALK';
    case 'driving-car':
    default:
      return 'DRIVE';
  }
}

/**
 * Decode a Google Encoded Polyline string into GeoJSON `[longitude, latitude][]`
 * pairs so it matches OpenRouteService and `RouteCache.routeGeometry`.
 */
export function decodeEncodedPolyline(encoded: string): number[][] {
  const coordinates: number[][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    coordinates.push([lng / 1e5, lat / 1e5]);
  }

  return coordinates;
}

function parseGoogleDurationMinutes(durationStr: string | undefined): number {
  if (!durationStr) return 0;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(durationStr.trim());
  if (!match) return 0;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) ? seconds / 60 : 0;
}

export async function calculateGoogleRoute(
  apiKey: string,
  from: GoogleRouteCoordinates,
  to: GoogleRouteCoordinates,
  profile: InternalRouteProfile
): Promise<{ distance: number; duration: number; geometry?: number[][] }> {
  if (from.latitude === to.latitude && from.longitude === to.longitude) {
    throw new Error('Start and end coordinates are identical');
  }

  const response = await axios.post<GoogleComputeRoutesResponse>(
    ROUTES_API_URL,
    {
      origin: {
        location: { latLng: { latitude: from.latitude, longitude: from.longitude } },
      },
      destination: {
        location: { latLng: { latitude: to.latitude, longitude: to.longitude } },
      },
      travelMode: mapProfileToTravelMode(profile),
      computeAlternativeRoutes: false,
      units: 'METRIC',
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
      },
      timeout: HTTP_TIMEOUT_MS,
    }
  );

  const route = response.data?.routes?.[0];
  if (!route) {
    throw new GoogleNoRouteError();
  }

  const distanceMeters = typeof route.distanceMeters === 'number' ? route.distanceMeters : 0;
  const encoded = route.polyline?.encodedPolyline;
  const geometry = encoded ? decodeEncodedPolyline(encoded) : undefined;

  return {
    distance: distanceMeters / 1000,
    duration: parseGoogleDurationMinutes(route.duration),
    geometry: geometry && geometry.length > 0 ? geometry : undefined,
  };
}
