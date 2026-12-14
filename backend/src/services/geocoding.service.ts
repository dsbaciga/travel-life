import axios from 'axios';
import config from '../config';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { decryptSecret } from '../security/encryption';
import { publicRequestOptions } from '../security/integrationRequestGuard';
import { validateUrlNotInternal } from '../security/urlValidation';
import type { ParsedAcceptLanguage } from '../http/acceptLanguage';
import { NominatimBusyError, isPublicNominatim, waitForNominatimSlot } from './_shared/nominatimThrottle';
import { getUserIntegrations, getUserPreferences } from './_shared/userSettings';
import type { NormalizedGeocodeResult } from '../types/googleMaps.types';

const USER_AGENT = 'TravelLife/1.0 (self-hosted travel journal; geocoding)';
const HTTP_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
/** Half-width in degrees of the box that nudges a Nominatim search towards a point (about 55 km). */
const NOMINATIM_BIAS_DEGREES = 0.5;

export interface GeocodingLookupOptions {
  /** The browser's validated Accept-Language: names come back in the user's language. */
  language?: ParsedAcceptLanguage | null;
  /**
   * Longest to wait for the public Nominatim's one-a-second slot before giving up with a 503.
   * Bulk callers pass what is left of their time budget.
   */
  maxWaitMs?: number;
}

export interface SearchPlacesOptions extends GeocodingLookupOptions {
  limit?: number;
  biasLat?: number;
  biasLng?: number;
}

const ALLOWED_GOOGLE_MAPS_HOSTS = new Set([
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.app.goo.gl',
  'goo.gl',
]);

interface NominatimAddress {
  road?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  hamlet?: string;
  state?: string;
  country?: string;
  country_code?: string;
  postcode?: string;
}

interface NominatimResult {
  place_id?: number | string;
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  address?: NominatimAddress;
}

interface GoogleAddressComponent {
  longText?: string;
  shortText?: string;
  long_name?: string;
  short_name?: string;
  types?: string[];
}

interface GooglePlaceNewResult {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  addressComponents?: GoogleAddressComponent[];
  primaryType?: string;
}

interface GoogleGeocodeApiResult {
  place_id?: string;
  formatted_address?: string;
  geometry?: { location?: { lat?: number; lng?: number } };
  address_components?: GoogleAddressComponent[];
}

function parseGoogleAddressComponents(components: GoogleAddressComponent[] | undefined) {
  if (!components || components.length === 0) return undefined;

  const find = (type: string) => components.find((c) => c.types?.includes(type));
  const longOf = (c?: GoogleAddressComponent) => c?.longText ?? c?.long_name;
  const shortOf = (c?: GoogleAddressComponent) => c?.shortText ?? c?.short_name;

  const road = longOf(find('route'));
  const city =
    longOf(find('locality')) ||
    longOf(find('postal_town')) ||
    longOf(find('sublocality_level_1')) ||
    longOf(find('administrative_area_level_2'));
  const state = longOf(find('administrative_area_level_1'));
  const countryComp = find('country');
  const country = longOf(countryComp);
  const countryCode = shortOf(countryComp)?.toUpperCase();
  const postcode = longOf(find('postal_code'));

  return {
    ...(road ? { road } : {}),
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(country ? { country } : {}),
    ...(countryCode && /^[A-Z]{2}$/.test(countryCode) ? { countryCode } : {}),
    ...(postcode ? { postcode } : {}),
  };
}

function mapNominatimResult(item: NominatimResult): NormalizedGeocodeResult | null {
  const lat = Number(item.lat);
  const lon = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !item.display_name) return null;

  const addr = item.address;
  const city =
    addr?.city || addr?.town || addr?.village || addr?.municipality || addr?.hamlet || undefined;
  const countryCode = addr?.country_code?.trim().toUpperCase();

  return {
    placeId: String(item.place_id ?? `${lat},${lon}`),
    name: item.name?.trim() || item.display_name.split(',')[0].trim(),
    displayName: item.display_name,
    latitude: lat,
    longitude: lon,
    address: addr
      ? {
          road: addr.road,
          city,
          state: addr.state,
          country: addr.country,
          countryCode: countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : undefined,
          postcode: addr.postcode,
        }
      : undefined,
    categoryHint: item.type,
    provider: 'nominatim',
  };
}

export function isGoogleMapsHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (ALLOWED_GOOGLE_MAPS_HOSTS.has(lower)) return true;
  return /^(?:(?:www|maps)\.)?google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(lower);
}

/**
 * Extract coordinates and/or place name directly from a Google Maps URL.
 * Supports `@lat,lng`, `!3d<lat>!4d<lng>`, `q=lat,lng`, and `/place/<Name>/`.
 */
export function parseGoogleMapsUrl(rawUrl: string): {
  name?: string;
  latitude?: number;
  longitude?: number;
  query?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {};
  }

  let name: string | undefined;
  const placeMatch = /\/maps\/place\/([^/@]+)/.exec(parsed.pathname);
  if (placeMatch?.[1]) {
    try {
      name = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
    } catch {
      name = placeMatch[1].replace(/\+/g, ' ').trim();
    }
  }

  // Prefer exact pin coordinates (!3d<lat>!4d<lng>) over viewport center (@lat,lng)
  const pinMatch = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(rawUrl);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { name, latitude: lat, longitude: lng };
    }
  }

  const atMatch = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(rawUrl);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { name, latitude: lat, longitude: lng };
    }
  }

  const qParam = parsed.searchParams.get('q') || parsed.searchParams.get('query');
  if (qParam) {
    const coordMatch = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(qParam.trim());
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { name, latitude: lat, longitude: lng };
      }
    }
    return { name: name || qParam.trim(), query: qParam.trim() };
  }

  return { name, query: name };
}

async function resolveShortGoogleMapsUrl(rawUrl: string): Promise<string> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'https:' || !isGoogleMapsHost(parsed.hostname)) {
      throw new AppError('Paste a valid HTTPS Google Maps link.', 400);
    }

    await validateUrlNotInternal(currentUrl);

    // Only follow redirects for short links (goo.gl / maps.app.goo.gl)
    if (parsed.hostname !== 'maps.app.goo.gl' && parsed.hostname !== 'goo.gl') {
      return currentUrl;
    }

    const response = await axios.get(currentUrl, {
      ...publicRequestOptions(),
      maxRedirects: 0,
      maxContentLength: 64 * 1024,
      timeout: HTTP_TIMEOUT_MS,
      validateStatus: (status) => status >= 200 && status < 400,
      headers: { 'User-Agent': USER_AGENT },
    });

    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && typeof location === 'string') {
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return currentUrl;
  }

  throw new AppError('That Google Maps link redirected too many times.', 400);
}

class GeocodingService {
  private getNominatimBaseUrl(): string {
    return (config.placeSearch?.url || 'https://nominatim.openstreetmap.org').replace(/\/+$/, '');
  }

  private async getGoogleApiKeyIfEnabled(userId: number): Promise<string | null> {
    const [prefs, integrations] = await Promise.all([
      getUserPreferences(userId),
      getUserIntegrations(userId),
    ]);
    if (prefs.geocodingProvider !== 'google') return null;
    return decryptSecret(integrations.googleMapsApiKey);
  }

  private nominatimHeaders(language?: ParsedAcceptLanguage | null): Record<string, string> {
    return {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      ...(language ? { 'Accept-Language': language.header } : {}),
    };
  }

  /** Waits for the one-request-a-second slot, but only on the public OpenStreetMap server. */
  private async paceNominatim(baseUrl: string, userId: number, maxWaitMs?: number): Promise<void> {
    if (!isPublicNominatim(baseUrl)) return;
    try {
      await waitForNominatimSlot({ userId, maxWaitMs });
    } catch (error) {
      if (error instanceof NominatimBusyError) {
        throw new AppError('Place search is busy right now. Try again in a few seconds.', 503);
      }
      throw error;
    }
  }

  private async searchNominatim(
    userId: number,
    query: string,
    limit: number,
    options: SearchPlacesOptions = {}
  ): Promise<NormalizedGeocodeResult[]> {
    const baseUrl = this.getNominatimBaseUrl();
    const { biasLat, biasLng } = options;
    const hasBias =
      typeof biasLat === 'number' &&
      typeof biasLng === 'number' &&
      Number.isFinite(biasLat) &&
      Number.isFinite(biasLng);

    await this.paceNominatim(baseUrl, userId, options.maxWaitMs);
    const response = await axios.get<NominatimResult[]>(`${baseUrl}/search`, {
      params: {
        q: query,
        format: 'json',
        addressdetails: 1,
        limit,
        // A preference, not a filter: bounded stays off so places elsewhere still match.
        ...(hasBias
          ? {
              viewbox: [
                biasLng - NOMINATIM_BIAS_DEGREES,
                biasLat + NOMINATIM_BIAS_DEGREES,
                biasLng + NOMINATIM_BIAS_DEGREES,
                biasLat - NOMINATIM_BIAS_DEGREES,
              ].join(','),
              bounded: 0,
            }
          : {}),
      },
      headers: this.nominatimHeaders(options.language),
      timeout: HTTP_TIMEOUT_MS,
    });

    if (!Array.isArray(response.data)) return [];
    return response.data
      .map(mapNominatimResult)
      .filter((r): r is NormalizedGeocodeResult => r !== null);
  }

  private async reverseNominatim(
    userId: number,
    lat: number,
    lon: number,
    options?: GeocodingLookupOptions
  ): Promise<NormalizedGeocodeResult | null> {
    const language = options?.language;
    const baseUrl = this.getNominatimBaseUrl();
    await this.paceNominatim(baseUrl, userId, options?.maxWaitMs);
    const response = await axios.get<NominatimResult>(`${baseUrl}/reverse`, {
      params: {
        lat,
        lon,
        format: 'json',
        addressdetails: 1,
      },
      headers: this.nominatimHeaders(language),
      timeout: HTTP_TIMEOUT_MS,
    });

    return response.data ? mapNominatimResult(response.data) : null;
  }

  private async searchGooglePlaces(
    apiKey: string,
    query: string,
    limit: number,
    biasLat?: number,
    biasLng?: number,
    languageCode?: string | null
  ): Promise<NormalizedGeocodeResult[]> {
    const body: Record<string, unknown> = {
      textQuery: query,
      maxResultCount: Math.min(Math.max(limit, 1), 10),
      ...(languageCode ? { languageCode } : {}),
    };
    if (
      typeof biasLat === 'number' &&
      typeof biasLng === 'number' &&
      Number.isFinite(biasLat) &&
      Number.isFinite(biasLng)
    ) {
      body.locationBias = {
        circle: {
          center: { latitude: biasLat, longitude: biasLng },
          radius: 50_000,
        },
      };
    }

    const response = await axios.post<{ places?: GooglePlaceNewResult[] }>(
      'https://places.googleapis.com/v1/places:searchText',
      body,
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents,places.primaryType',
        },
        timeout: HTTP_TIMEOUT_MS,
      }
    );

    const places = Array.isArray(response.data?.places) ? response.data.places : [];
    const results: NormalizedGeocodeResult[] = [];

    for (const p of places) {
      const lat = p.location?.latitude;
      const lng = p.location?.longitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;
      const name = p.displayName?.text?.trim() || p.formattedAddress?.split(',')[0]?.trim() || query;
      const displayName = p.formattedAddress
        ? p.formattedAddress.toLowerCase().startsWith(name.toLowerCase())
          ? p.formattedAddress
          : `${name}, ${p.formattedAddress}`
        : name;

      results.push({
        placeId: p.id || `${lat},${lng}`,
        googlePlaceId: p.id,
        name,
        displayName,
        latitude: lat,
        longitude: lng,
        address: parseGoogleAddressComponents(p.addressComponents),
        categoryHint: p.primaryType,
        provider: 'google',
      });
    }

    return results;
  }

  private async reverseGoogle(
    apiKey: string,
    lat: number,
    lon: number,
    languageCode?: string | null
  ): Promise<NormalizedGeocodeResult | null> {
    const response = await axios.get<{ status?: string; results?: GoogleGeocodeApiResult[] }>(
      'https://maps.googleapis.com/maps/api/geocode/json',
      {
        params: { latlng: `${lat},${lon}`, key: apiKey, ...(languageCode ? { language: languageCode } : {}) },
        timeout: HTTP_TIMEOUT_MS,
      }
    );

    if (response.data?.status !== 'OK' || !response.data.results?.length) {
      if (response.data?.status === 'REQUEST_DENIED' || response.data?.status === 'OVER_QUERY_LIMIT') {
        throw new Error(`Google Geocoding API returned ${response.data.status}`);
      }
      return null;
    }

    const first = response.data.results[0];
    const rLat = first.geometry?.location?.lat ?? lat;
    const rLng = first.geometry?.location?.lng ?? lon;
    const formatted = first.formatted_address || `${rLat.toFixed(5)}, ${rLng.toFixed(5)}`;

    return {
      placeId: first.place_id || `${rLat},${rLng}`,
      googlePlaceId: first.place_id,
      name: formatted.split(',')[0].trim(),
      displayName: formatted,
      latitude: rLat,
      longitude: rLng,
      address: parseGoogleAddressComponents(first.address_components),
      provider: 'google',
    };
  }

  async searchPlaces(
    userId: number,
    query: string,
    options?: SearchPlacesOptions
  ): Promise<{ results: NormalizedGeocodeResult[]; provider: 'nominatim' | 'google'; fallbackUsed: boolean }> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return { results: [], provider: 'nominatim', fallbackUsed: false };
    }

    const limit = Math.min(Math.max(options?.limit ?? 5, 1), 10);
    const googleKey = await this.getGoogleApiKeyIfEnabled(userId);

    if (googleKey) {
      try {
        const results = await this.searchGooglePlaces(
          googleKey,
          trimmed,
          limit,
          options?.biasLat,
          options?.biasLng,
          options?.language?.languageCode
        );
        return { results, provider: 'google', fallbackUsed: false };
      } catch (error) {
        logger.warn(
          `[Geocoding] Google Places search failed, falling back to Nominatim: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        const results = await this.searchNominatim(userId, trimmed, limit, options);
        return { results, provider: 'nominatim', fallbackUsed: true };
      }
    }

    const results = await this.searchNominatim(userId, trimmed, limit, options);
    return { results, provider: 'nominatim', fallbackUsed: false };
  }

  async reverseGeocode(
    userId: number,
    lat: number,
    lon: number,
    options?: GeocodingLookupOptions
  ): Promise<{ result: NormalizedGeocodeResult | null; provider: 'nominatim' | 'google'; fallbackUsed: boolean }> {
    const googleKey = await this.getGoogleApiKeyIfEnabled(userId);

    if (googleKey) {
      try {
        const result = await this.reverseGoogle(googleKey, lat, lon, options?.language?.languageCode);
        return { result, provider: 'google', fallbackUsed: false };
      } catch (error) {
        logger.warn(
          `[Geocoding] Google reverse geocode failed, falling back to Nominatim: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        const result = await this.reverseNominatim(userId, lat, lon, options);
        return { result, provider: 'nominatim', fallbackUsed: true };
      }
    }

    const result = await this.reverseNominatim(userId, lat, lon, options);
    return { result, provider: 'nominatim', fallbackUsed: false };
  }

  async resolveGoogleMapsUrl(
    userId: number,
    rawUrl: string,
    options?: GeocodingLookupOptions
  ): Promise<NormalizedGeocodeResult> {
    let resolvedUrl: string;
    try {
      resolvedUrl = await resolveShortGoogleMapsUrl(rawUrl);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("Couldn't follow that Google Maps link. Check the URL and try again.", 400);
    }

    const parsed = parseGoogleMapsUrl(resolvedUrl);

    if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
      try {
        const reversed = await this.reverseGeocode(userId, parsed.latitude, parsed.longitude, options);
        if (reversed.result) {
          return {
            ...reversed.result,
            name: parsed.name || reversed.result.name,
            latitude: parsed.latitude,
            longitude: parsed.longitude,
          };
        }
      } catch {
        // Fall through with parsed coordinates
      }

      return {
        placeId: `${parsed.latitude},${parsed.longitude}`,
        name: parsed.name || 'Saved place',
        displayName: parsed.name || `${parsed.latitude.toFixed(5)}, ${parsed.longitude.toFixed(5)}`,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        provider: 'nominatim',
      };
    }

    const searchQuery = parsed.query || parsed.name;
    if (searchQuery) {
      const search = await this.searchPlaces(userId, searchQuery, {
        limit: 1,
        language: options?.language,
        maxWaitMs: options?.maxWaitMs,
      });
      if (search.results.length > 0) {
        return search.results[0];
      }
    }

    throw new AppError(
      "We couldn't find a place or coordinates in that Google Maps link.",
      400
    );
  }
}

export const geocodingService = new GeocodingService();
export default geocodingService;
