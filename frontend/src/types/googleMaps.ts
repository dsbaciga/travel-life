export type MapProvider = 'openstreetmap' | 'google';
export type GoogleMapType = 'roadmap' | 'satellite' | 'terrain' | 'hybrid';
export type GeocodingProviderType = 'nominatim' | 'google';
export type RoutingProviderType = 'openrouteservice' | 'google';

export interface GoogleMapsSettings {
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

/** A resolved Maps link, with the place already on the trip it repeats (when asked for a trip). */
export interface ResolvedGoogleMapsPlace extends NormalizedGeocodeResult {
  duplicateOf?: { id: number; name: string } | null;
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

export interface TakeoutPreviewResponse {
  places: TakeoutParsedPlace[];
  total: number;
  duplicateCount: number;
}

export interface TakeoutCommitResponse {
  importedCount: number;
  skippedDuplicates: number;
  /** Places saved without a location: nothing found, no lookup asked for, or out of time. */
  unresolvedCount: number;
  /** Places that could not be saved. */
  failedCount: number;
  createdIds: number[];
}
