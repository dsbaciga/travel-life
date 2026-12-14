import axios from 'axios';
import apiAxios from '../lib/axios';
import { useAuthStore } from '../store/authStore';
import type { NormalizedGeocodeResult } from '../types/googleMaps';

export type GeocodingResult = {
  place_id: number | string;
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    road?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    hamlet?: string;
    state?: string;
    country?: string;
    /** ISO 3166-1 alpha-2, lower case (Nominatim, with addressdetails=1). */
    country_code?: string;
    postcode?: string;
  };
  type?: string;
  importance?: number;
};

/**
 * The geocoder's ISO 3166-1 alpha-2 country for a result, upper-cased, or undefined when the
 * result has none. Stored on `Location.countryCode`; the backend derives it from the address
 * text when the client cannot supply it.
 */
export function countryCodeFromGeocode(result: GeocodingResult | null | undefined): string | undefined {
  const code = result?.address?.country_code?.trim().toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : undefined;
}

/**
 * The city of a geocoder result: the first of city, town, village, municipality and hamlet
 * the result has, or undefined when it has none. Sent as `Location.city` so places group by
 * city; the backend derives one from the address text when this is not sent.
 */
export function cityFromGeocode(result: GeocodingResult | null | undefined): string | undefined {
  const address = result?.address;
  if (!address) return undefined;
  const city = [address.city, address.town, address.village, address.municipality, address.hamlet]
    .map((part) => part?.trim())
    .find((part): part is string => Boolean(part));
  return city || undefined;
}

function toLegacyResult(item: NormalizedGeocodeResult): GeocodingResult {
  return {
    place_id: item.placeId,
    display_name: item.displayName,
    lat: String(item.latitude),
    lon: String(item.longitude),
    address: item.address
      ? {
          road: item.address.road,
          city: item.address.city,
          state: item.address.state,
          country: item.address.country,
          country_code: item.address.countryCode?.toLowerCase(),
          postcode: item.address.postcode,
        }
      : undefined,
    type: item.categoryHint,
  };
}

/**
 * Only people who turned Google on for place search go through the backend. Everyone else
 * asks Nominatim straight from the browser, which keeps the browser's language on the request,
 * lets the service worker cache answers, and keeps everyone's traffic off the server's address.
 */
function usesBackendGeocoding(): boolean {
  return useAuthStore.getState().user?.geocodingProvider === 'google';
}

class GeocodingService {
  private baseUrl = 'https://nominatim.openstreetmap.org';

  async searchPlaces(query: string): Promise<GeocodingResult[]> {
    if (!query || query.trim().length < 3) {
      return [];
    }

    if (usesBackendGeocoding()) {
      try {
        // The browser adds its Accept-Language; the backend passes it on to Google.
        const response = await apiAxios.get<{
          results: NormalizedGeocodeResult[];
          provider: 'nominatim' | 'google';
          fallbackUsed: boolean;
        }>('/geocoding/search', {
          params: { q: query.trim(), limit: 5 },
        });
        if (Array.isArray(response.data?.results)) {
          return response.data.results.map(toLegacyResult);
        }
      } catch {
        // Google or the server is unavailable: ask Nominatim directly
      }
    }

    const response = await axios.get<GeocodingResult[]>(`${this.baseUrl}/search`, {
      params: {
        q: query,
        format: 'json',
        addressdetails: 1,
        limit: 5,
      },
    });

    return response.data;
  }

  async reverseGeocode(lat: number, lon: number): Promise<GeocodingResult | null> {
    if (usesBackendGeocoding()) {
      try {
        const response = await apiAxios.get<{
          result: NormalizedGeocodeResult | null;
          provider: 'nominatim' | 'google';
          fallbackUsed: boolean;
        }>('/geocoding/reverse', {
          params: { lat, lon },
        });
        if (response.data?.result) {
          return toLegacyResult(response.data.result);
        }
      } catch {
        // Google or the server is unavailable: ask Nominatim directly
      }
    }

    try {
      const response = await axios.get<GeocodingResult>(`${this.baseUrl}/reverse`, {
        params: {
          lat,
          lon,
          format: 'json',
          addressdetails: 1,
        },
      });

      return response.data;
    } catch (error) {
      console.error('Reverse geocoding error:', error);
      return null;
    }
  }
}

export default new GeocodingService();
