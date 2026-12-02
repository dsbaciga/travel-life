import type { GeocodingResult } from '../services/geocoding.service';
import { cityFromGeocode, countryCodeFromGeocode } from '../services/geocoding.service';
import type { CreateLocationInput } from '../types/location';

/** First part of a geocoder display name, which is the place's own name ("Eiffel Tower, Paris, ..."). */
export function placeNameFromGeocode(result: GeocodingResult): string {
  return result.display_name.split(',')[0].trim();
}

/**
 * The input that saves a geocoder result as a trip place: name, full address, country and
 * city (so the place lands in the right city of the by-city view), and coordinates.
 */
export function locationInputFromGeocode(tripId: number, result: GeocodingResult): CreateLocationInput {
  return {
    tripId,
    name: placeNameFromGeocode(result),
    address: result.display_name,
    countryCode: countryCodeFromGeocode(result),
    city: cityFromGeocode(result),
    latitude: parseFloat(result.lat),
    longitude: parseFloat(result.lon),
  };
}

/** "Name · City", or just the name when the place has no city. */
export function placeLabel(place: { name: string; city?: string | null }): string {
  return place.city ? `${place.name} · ${place.city}` : place.name;
}
