// GENERATED FILE - DO NOT EDIT.
// Vendored from packages/shared/src/constants/cityFromAddress.ts by packages/shared/scripts/sync-vendored.mjs.
// Edit the source and re-run the script.

/**
 * The city a place sits in, for browsing a trip "by city".
 *
 * Three sources, best first (see `Location.city` in schema.prisma):
 *
 * 1. The client geocoder (`address.city / town / village` of a Nominatim result), sent as `city`.
 * 2. The address text, parsed here. Best effort: addresses are free text and their order differs
 *    by country, so the parser only answers when the shape is recognisable and otherwise says
 *    null rather than guess.
 * 3. A reverse geocode of the coordinates, done slowly in the background
 *    (`cityBackfill.service.ts`), which also uses {@link cityFromNominatimAddress}.
 *
 * A city the user typed always wins. This file is pure: no I/O.
 */
import { listUnitedStatesStateNames, resolveCountryCodeFromName } from './countryFacts';

/** Longest city name stored (`locations.city` is VARCHAR(200)). */
export const CITY_MAX_LENGTH = 200;

const US_STATE_ABBREVIATIONS = new Set(
  (
    'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY ' +
    'NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'
  ).split(' ')
);

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

let usStateNames: ReadonlySet<string> | null = null;
function isUsStateName(segment: string): boolean {
  usStateNames ??= new Set(listUnitedStatesStateNames().map(fold));
  return usStateNames.has(fold(segment));
}

/** Trim, collapse whitespace, cap the length; null when nothing is left. */
export function normalizeCity(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned ? cleaned.slice(0, CITY_MAX_LENGTH) : null;
}

/** A segment that is only a postcode: mostly digits plus at most three letters ("75001", "SW1A 1AA"). */
function isPostcodeOnly(segment: string): boolean {
  const digits = segment.replace(/\D/g, '').length;
  const letters = segment.replace(/[^A-Za-z]/g, '').length;
  return /^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(segment) && digits >= 3 && letters <= 3;
}

/** "CA", "CA 94103", "California", "California 94103": a US state in its own segment. */
function isUsStateSegment(segment: string): boolean {
  const abbreviation = /^([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/.exec(segment);
  if (abbreviation) return US_STATE_ABBREVIATIONS.has(abbreviation[1]);
  const named = /^(.*?)(?:\s+\d{5}(?:-\d{4})?)?$/.exec(segment);
  return named !== null && isUsStateName(named[1]);
}

/** Segments that are administrative noise between a city and the country ("Orange County"). */
function isAdministrativeNoise(segment: string): boolean {
  return /\bcounty\b/i.test(segment) || /\bm[eé]tropolitaine?\b|^metropolitan\b/i.test(segment);
}

const STREET_WORDS =
  /\b(street|avenue|boulevard|road|lane|highway|strasse|stra(ß|ss)e|calle|rue|avenida|plaza|platz|via)\b/i;

/** Remove postcodes and a US state glued to the city inside one segment ("75001 Paris", "Oakland CA 94612"). */
function stripInlineNoise(segment: string): string {
  let text = segment.trim();
  text = text.replace(/\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?$/, (match) => {
    const abbreviation = match.trim().split(/\s+/)[0];
    return US_STATE_ABBREVIATIONS.has(abbreviation) ? '' : match;
  });
  text = text
    .replace(/^〒?\s*\d{3}-?\d{4}\s+/, '') // Japan: 150-0002
    .replace(/^\d{4}\s?[A-Z]{2}\s+/, '') // NL: 1011 AB
    .replace(/^\d{4,6}\s+/, '') // 75001 Paris
    .replace(/\s+[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/, '') // UK: SW1A 1AA
    .replace(/\s+\d{3}-?\d{4}$/, '') // Tokyo 150-0002
    .replace(/\s+\d{4,6}$/, ''); // Paris 75001
  return text.trim();
}

/**
 * Best guess of the city from address text such as "12 Rue de Rivoli, 75001 Paris, France" or
 * "1 Market St, San Francisco, CA 94103, USA". Null when the address does not have a recognisable
 * city (a bare name or street, or a city-only value we cannot tell from a street).
 *
 * Trailing country, postcode, US state, county and "metropolitan" segments are dropped; the last
 * remaining segment is the city. At least two segments must remain (name/street + city), or one
 * when a country was named ("Paris, France"), otherwise there is no way to tell a city from a
 * place name. Long OpenStreetMap display names are handled for the common US and European shapes;
 * the reverse-geocode job and the client geocoder are the reliable sources for the rest.
 */
export function deriveCityFromAddress(address: string | null | undefined): string | null {
  if (typeof address !== 'string') return null;
  const segments = address
    .split(',')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  if (segments.length === 0) return null;

  let countryNamed = false;
  if (resolveCountryCodeFromName(segments[segments.length - 1])) {
    segments.pop();
    countryNamed = true;
  }

  while (segments.length > 0) {
    const last = segments[segments.length - 1];
    if (isPostcodeOnly(last) || isUsStateSegment(last) || isAdministrativeNoise(last)) {
      segments.pop();
      continue;
    }
    break;
  }

  if (segments.length === 0) return null;
  if (segments.length === 1 && !countryNamed) return null;

  const city = normalizeCity(stripInlineNoise(segments[segments.length - 1]));
  if (!city || /\d/.test(city) || STREET_WORDS.test(city)) return null;
  return city;
}

/** The slice of a Nominatim `address` object that can name a city. Every key is optional. */
export interface NominatimAddressParts {
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  hamlet?: string;
  city_district?: string;
  suburb?: string;
  county?: string;
  state?: string;
  country_code?: string;
}

/**
 * The city of a Nominatim `address` object (reverse geocode or `addressdetails=1` search).
 * Order: city, town, village, municipality, hamlet. Districts and suburbs are deliberately not
 * used: "Shibuya" is not the city of a place in Tokyo. City-states report only a `state`
 * (Singapore, Hong Kong, Berlin), so that is the last resort when there is no other locality.
 */
export function cityFromNominatimAddress(address: NominatimAddressParts | null | undefined): string | null {
  if (!address) return null;
  const direct = [address.city, address.town, address.village, address.municipality, address.hamlet];
  for (const candidate of direct) {
    const city = normalizeCity(candidate);
    if (city) return city;
  }
  if (address.state && !address.county && !address.city_district) {
    return normalizeCity(address.state);
  }
  return null;
}

/** The `city` to store when a place is created: the supplied one, else the one in the address. */
export function deriveLocationCity(city: string | null | undefined, address: string | null | undefined): string | null {
  return normalizeCity(city) ?? deriveCityFromAddress(address);
}

/**
 * What to write to `city` when a place is updated, or `undefined` to leave the stored value.
 *
 * - A city in the request is stored as given; an explicit null clears it and re-derives it from
 *   the (new or existing) address.
 * - An address change without a city re-derives from the new address, but keeps the stored city
 *   when the new text has nothing recognisable (fixing a typo must not blank the city).
 * - `resetLookup` is true whenever the stored value changes or the address or coordinates move,
 *   so the background job looks the place up again if it still has no city.
 */
export function resolveLocationCityUpdate(
  data: {
    city?: string | null;
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  },
  existing: { city: string | null; address: string | null; latitude: number | null; longitude: number | null }
): { city?: string | null; resetLookup: boolean } {
  const nextAddress = data.address !== undefined ? data.address : existing.address;
  const addressChanged = data.address !== undefined && (data.address ?? null) !== existing.address;
  const coordsChanged =
    (data.latitude !== undefined && (data.latitude ?? null) !== existing.latitude) ||
    (data.longitude !== undefined && (data.longitude ?? null) !== existing.longitude);

  let city: string | null | undefined;
  if (data.city !== undefined) {
    city = deriveLocationCity(data.city, nextAddress);
  } else if (addressChanged) {
    city = deriveCityFromAddress(nextAddress) ?? undefined;
  }

  const changed = city !== undefined && city !== existing.city;
  return { city, resetLookup: changed || addressChanged || coordsChanged };
}
