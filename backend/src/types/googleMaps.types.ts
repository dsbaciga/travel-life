import { z } from 'zod';

export const MAP_PROVIDERS = ['openstreetmap', 'google'] as const;
export type MapProvider = (typeof MAP_PROVIDERS)[number];

export const GOOGLE_MAP_TYPES = ['roadmap', 'satellite', 'terrain', 'hybrid'] as const;
export type GoogleMapType = (typeof GOOGLE_MAP_TYPES)[number];

export const GEOCODING_PROVIDERS = ['nominatim', 'google'] as const;
export type GeocodingProviderType = (typeof GEOCODING_PROVIDERS)[number];

export const ROUTING_PROVIDERS = ['openrouteservice', 'google'] as const;
export type RoutingProviderType = (typeof ROUTING_PROVIDERS)[number];

export const updateGoogleMapsSettingsSchema = z.object({
  apiKey: z.string().trim().max(500).nullable().optional(),
  mapProvider: z.enum(MAP_PROVIDERS).optional(),
  googleMapType: z.enum(GOOGLE_MAP_TYPES).optional(),
  geocodingProvider: z.enum(GEOCODING_PROVIDERS).optional(),
  routingProvider: z.enum(ROUTING_PROVIDERS).optional(),
});

export type UpdateGoogleMapsSettingsInput = z.infer<typeof updateGoogleMapsSettingsSchema>;

export const testGoogleMapsSettingsSchema = z.object({
  apiKey: z.string().trim().min(1).max(500).optional(),
});

export const resolveGoogleUrlSchema = z.object({
  url: z.string().trim().url().max(2000),
  // When given, the answer says whether the place is already on this trip.
  tripId: z.coerce.number().int().positive().optional(),
});

export const commitTakeoutSchema = z.object({
  tripId: z.coerce.number().int().positive(),
  resolveMissingCoordinates: z.boolean().optional(),
  places: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(500),
        address: z.string().max(1000).nullable().optional(),
        countryCode: z.string().max(2).nullable().optional(),
        latitude: z.number().min(-90).max(90).nullable().optional(),
        longitude: z.number().min(-180).max(180).nullable().optional(),
        notes: z.string().max(5000).nullable().optional(),
        googleMapsUrl: z.string().max(2000).nullable().optional(),
        googlePlaceId: z.string().max(255).nullable().optional(),
      })
    )
    .min(1)
    // Same limit as MAX_PLACES_PER_COMMIT in googleMapsImport.service.ts; the web app sends batches of 25.
    .max(50),
});

export interface GoogleMapsSettingsResponse {
  apiKeySet: boolean;
  mapProvider: MapProvider;
  googleMapType: GoogleMapType;
  geocodingProvider: GeocodingProviderType;
  routingProvider: RoutingProviderType;
}

export type GoogleApiProbeStatus = 'ok' | 'denied' | 'error';

export interface GoogleMapsTestResult {
  geocoding: GoogleApiProbeStatus;
  places: GoogleApiProbeStatus;
  routes: GoogleApiProbeStatus;
  mapTiles: GoogleApiProbeStatus;
  messages: Partial<Record<'geocoding' | 'places' | 'routes' | 'mapTiles', string>>;
}

export interface NormalizedGeocodeResult {
  placeId: string;
  googlePlaceId?: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
  address?: {
    road?: string;
    city?: string;
    state?: string;
    country?: string;
    countryCode?: string;
    postcode?: string;
  };
  categoryHint?: string;
  provider: 'nominatim' | 'google';
}

export interface TakeoutParsedPlace {
  index: number;
  name: string;
  address?: string | null;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  googleMapsUrl?: string | null;
  googlePlaceId?: string | null;
  isDuplicate: boolean;
  /** Where the repeat is: already on the trip, or an earlier row of the same file. */
  duplicateOf?: 'trip' | 'file' | null;
  needsGeocoding: boolean;
}
