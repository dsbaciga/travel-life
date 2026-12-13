import prisma from '../config/database';
import { AppError } from '../errors/errors';
import { verifyTripAccessWithPermission } from './_shared/tripAccess';
import logger from '../config/logger';
import type { ParsedAcceptLanguage } from '../http/acceptLanguage';
import geocodingService, { parseGoogleMapsUrl } from './geocoding.service';
import locationService from './location.service';
import { findSamePlace, type PlaceIdentity } from './_shared/placeDuplicates';
import type { TakeoutParsedPlace } from '../types/googleMaps.types';

interface RawTakeoutPlace {
  name: string;
  address?: string | null;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  googleMapsUrl?: string | null;
  googlePlaceId?: string | null;
}

/**
 * Parse a simple RFC-4180 CSV string (supporting quoted fields with commas/newlines).
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

const MAX_TAKEOUT_ENTRIES = 2000;
/**
 * Places accepted by one commit request. The web app sends them in batches of 25, so a file of
 * any previewable size imports and every place gets a lookup. Keep this in step with
 * `commitTakeoutSchema` and the modal's batch size.
 */
export const MAX_PLACES_PER_COMMIT = 50;
/**
 * Time a commit spends on lookups. Requests time out at 120 s, and one slow lookup (a link, then
 * the name search, each up to 10 s plus the Nominatim one-a-second wait) can run past this
 * budget, so it leaves room for that and for saving. Places not reached are saved without a location.
 */
export const LOOKUP_BUDGET_MS = 75_000;

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/** Valid, non-zero coordinates from numbers or numeric strings, else nulls. */
function toCoordinates(
  rawLat: unknown,
  rawLng: unknown
): { latitude: number | null; longitude: number | null } {
  const lat = typeof rawLat === 'string' && !rawLat.trim() ? NaN : Number(rawLat);
  const lng = typeof rawLng === 'string' && !rawLng.trim() ? NaN : Number(rawLng);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
  ) {
    return { latitude: lat, longitude: lng };
  }
  return { latitude: null, longitude: null };
}

/**
 * Parse Google Takeout GeoJSON (`Saved Places.json`) or CSV (`Favorites.csv`, `Want to go.csv`).
 */
export function parseGoogleTakeoutFile(content: string, filename: string): RawTakeoutPlace[] {
  const lowerName = filename.toLowerCase();
  const trimmed = content.trim();

  if (lowerName.endsWith('.json') || lowerName.endsWith('.geojson') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AppError("That file isn't valid JSON. Export Saved Places from Google Takeout and try again.", 400);
    }

    const features =
      parsed && typeof parsed === 'object' && Array.isArray((parsed as { features?: unknown }).features)
        ? (parsed as { features: Array<Record<string, unknown>> }).features
        : null;

    if (!features) {
      throw new AppError("That JSON file doesn't look like a Google Takeout Saved Places export.", 400);
    }

    const places: RawTakeoutPlace[] = [];
    for (const feature of features) {
      if (places.length >= MAX_TAKEOUT_ENTRIES) break;
      const props = (feature.properties && typeof feature.properties === 'object'
        ? feature.properties
        : {}) as Record<string, unknown>;
      // Current exports use `properties.location` with name/address/country_code; older ones
      // used `properties.Location` with "Business Name", "Address" and "Country Code". Accept both.
      const rawLoc = props.location ?? props.Location;
      const loc = (rawLoc && typeof rawLoc === 'object' ? rawLoc : {}) as Record<string, unknown>;
      const geom = (feature.geometry && typeof feature.geometry === 'object'
        ? feature.geometry
        : {}) as { coordinates?: unknown };

      let latitude: number | null = null;
      let longitude: number | null = null;
      if (Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        ({ latitude, longitude } = toCoordinates(geom.coordinates[1], geom.coordinates[0]));
      }
      if (latitude === null) {
        const geo = loc['Geo Coordinates'];
        if (geo && typeof geo === 'object') {
          const g = geo as Record<string, unknown>;
          ({ latitude, longitude } = toCoordinates(g.Latitude ?? g.latitude, g.Longitude ?? g.longitude));
        }
      }

      const name =
        firstString(loc.name, loc['Business Name']) ||
        firstString(props.Title, props.title) ||
        null;

      if (!name) continue;

      const address = firstString(loc.address, loc.Address, props.address) || null;

      const rawCountry = firstString(loc.country_code, loc['Country Code'])?.toUpperCase() ?? null;
      const countryCode = rawCountry && /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

      const googleMapsUrl =
        firstString(props['Google Maps URL'], props.google_maps_url) || null;

      const notes = firstString(props.Comment, props.Note) || null;

      places.push({
        name,
        address,
        countryCode,
        latitude,
        longitude,
        notes,
        googleMapsUrl,
      });
    }

    return places;
  }

  // CSV format (Google Takeout -> Saved/*.csv: Title, Note, URL, Tags, Comment)
  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    throw new AppError('That CSV file has no places to import.', 400);
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const titleIdx = headers.findIndex((h) => h === 'title' || h === 'name');
  const urlIdx = headers.findIndex((h) => h === 'url' || h === 'google maps url');
  const noteIdx = headers.findIndex((h) => h === 'note' || h === 'notes');
  const commentIdx = headers.findIndex((h) => h === 'comment');

  if (titleIdx === -1) {
    throw new AppError('CSV must include a Title or Name column (from Google Takeout Saved lists).', 400);
  }

  const places: RawTakeoutPlace[] = [];
  for (let i = 1; i < rows.length; i++) {
    if (places.length >= MAX_TAKEOUT_ENTRIES) break;
    const r = rows[i];
    const name = r[titleIdx]?.trim();
    if (!name) continue;

    const url = urlIdx >= 0 ? r[urlIdx]?.trim() || null : null;
    const noteParts = [
      noteIdx >= 0 ? r[noteIdx]?.trim() : '',
      commentIdx >= 0 ? r[commentIdx]?.trim() : '',
    ].filter(Boolean);

    let latitude: number | null = null;
    let longitude: number | null = null;
    if (url) {
      const fromUrl = parseGoogleMapsUrl(url);
      if (typeof fromUrl.latitude === 'number' && typeof fromUrl.longitude === 'number') {
        latitude = fromUrl.latitude;
        longitude = fromUrl.longitude;
      }
    }

    places.push({
      name,
      notes: noteParts.length > 0 ? noteParts.join('\n') : null,
      googleMapsUrl: url,
      latitude,
      longitude,
    });
  }

  return places;
}

export interface TakeoutCommitPlace {
  name: string;
  address?: string | null;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  googleMapsUrl?: string | null;
  googlePlaceId?: string | null;
}

export interface TakeoutCommitResult {
  importedCount: number;
  skippedDuplicates: number;
  /** Places saved without coordinates: no lookup was asked for, it found nothing, or time ran out. */
  unresolvedCount: number;
  /** Places that could not be saved. */
  failedCount: number;
  createdIds: number[];
}

type ExistingPlace = PlaceIdentity & { id: number };

interface LookupHit {
  latitude: number;
  longitude: number;
  displayName: string;
  countryCode: string | null;
  city: string | null;
  googlePlaceId: string | null;
}

const hasCoords = (p: { latitude?: number | null; longitude?: number | null }): boolean =>
  typeof p.latitude === 'number' && typeof p.longitude === 'number';

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

class GoogleMapsImportService {
  private async loadExistingPlaces(tripId: number): Promise<ExistingPlace[]> {
    const rows = await prisma.location.findMany({
      where: { tripId },
      select: {
        id: true,
        name: true,
        address: true,
        googlePlaceId: true,
        latitude: true,
        longitude: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      address: row.address,
      googlePlaceId: row.googlePlaceId,
      latitude: row.latitude === null ? null : Number(row.latitude),
      longitude: row.longitude === null ? null : Number(row.longitude),
    }));
  }

  /** The trip's own places, as the point a search should lean towards (median of their coordinates). */
  private searchBias(existing: ExistingPlace[]): { biasLat?: number; biasLng?: number } {
    const located = existing.filter((p) => hasCoords(p));
    if (located.length === 0) return {};
    return {
      biasLat: median(located.map((p) => p.latitude as number)),
      biasLng: median(located.map((p) => p.longitude as number)),
    };
  }

  /**
   * The place already on the trip that `place` repeats, or null. Used by the pasted-link flow
   * to warn before the same place is added twice; same rule as the Takeout import.
   */
  async findDuplicateOnTrip(
    userId: number,
    tripId: number,
    place: PlaceIdentity
  ): Promise<{ id: number; name: string } | null> {
    await verifyTripAccessWithPermission(userId, tripId, 'edit');
    const existing = await this.loadExistingPlaces(tripId);
    const match = findSamePlace(place, existing);
    return match ? { id: match.id, name: match.name } : null;
  }

  async previewTakeoutImport(
    userId: number,
    tripId: number,
    content: string,
    filename: string
  ): Promise<{ places: TakeoutParsedPlace[]; total: number; duplicateCount: number }> {
    await verifyTripAccessWithPermission(userId, tripId, 'edit');

    const parsed = parseGoogleTakeoutFile(content, filename);
    const existing = await this.loadExistingPlaces(tripId);
    const seenInFile: PlaceIdentity[] = [];

    const places: TakeoutParsedPlace[] = parsed.map((p, index) => {
      const onTrip = findSamePlace(p, existing);
      const repeatInFile = onTrip ? undefined : findSamePlace(p, seenInFile);
      const isDuplicate = Boolean(onTrip || repeatInFile);
      if (!isDuplicate) seenInFile.push(p);
      return {
        index,
        name: p.name,
        address: p.address ?? null,
        countryCode: p.countryCode ?? null,
        latitude: p.latitude ?? null,
        longitude: p.longitude ?? null,
        notes: p.notes ?? null,
        googleMapsUrl: p.googleMapsUrl ?? null,
        googlePlaceId: p.googlePlaceId ?? null,
        isDuplicate,
        duplicateOf: onTrip ? 'trip' : repeatInFile ? 'file' : null,
        needsGeocoding: !hasCoords(p),
      };
    });

    return {
      places,
      total: places.length,
      duplicateCount: places.filter((p) => p.isDuplicate).length,
    };
  }

  /**
   * Find coordinates for a place that has none: its Maps link first, and when the link cannot
   * be resolved (an http `?cid=` link, say) or gives nothing, a search by name and address
   * leaning towards the trip's other places.
   */
  private async lookupPlace(
    userId: number,
    item: TakeoutCommitPlace & { name: string },
    bias: { biasLat?: number; biasLng?: number },
    language: ParsedAcceptLanguage | null | undefined,
    deadline: number
  ): Promise<LookupHit | null> {
    const toHit = (r: Awaited<ReturnType<typeof geocodingService.resolveGoogleMapsUrl>>): LookupHit => ({
      latitude: r.latitude,
      longitude: r.longitude,
      displayName: r.displayName,
      countryCode: r.address?.countryCode ?? null,
      city: r.address?.city ?? null,
      googlePlaceId: r.googlePlaceId ?? null,
    });

    if (item.googleMapsUrl) {
      try {
        return toHit(await geocodingService.resolveGoogleMapsUrl(userId, item.googleMapsUrl, {
            language,
            maxWaitMs: Math.max(0, deadline - Date.now()),
          }));
      } catch {
        // Fall through to a search by name and address.
      }
    }

    if (Date.now() >= deadline) return null;
    try {
      const query = item.address ? `${item.name}, ${item.address}` : item.name;
      const search = await geocodingService.searchPlaces(userId, query, {
        limit: 1,
        language,
        maxWaitMs: Math.max(0, deadline - Date.now()),
        ...bias,
      });
      return search.results[0] ? toHit(search.results[0]) : null;
    } catch {
      return null;
    }
  }

  async commitTakeoutImport(
    userId: number,
    tripId: number,
    places: TakeoutCommitPlace[],
    options?: { resolveMissingCoordinates?: boolean; language?: ParsedAcceptLanguage | null }
  ): Promise<TakeoutCommitResult> {
    await verifyTripAccessWithPermission(userId, tripId, 'edit');
    if (places.length > MAX_PLACES_PER_COMMIT) {
      throw new AppError(`Import at most ${MAX_PLACES_PER_COMMIT} places at a time.`, 400);
    }

    const known = await this.loadExistingPlaces(tripId);
    const bias = this.searchBias(known);
    const deadline = Date.now() + LOOKUP_BUDGET_MS;

    const result: TakeoutCommitResult = {
      importedCount: 0,
      skippedDuplicates: 0,
      unresolvedCount: 0,
      failedCount: 0,
      createdIds: [],
    };

    for (const item of places) {
      const name = item.name.trim().slice(0, 500);
      if (!name) continue;

      const candidate: PlaceIdentity = { ...item, name };
      const willLookUp = Boolean(options?.resolveMissingCoordinates) && !hasCoords(item) && Date.now() < deadline;
      // Before a lookup only a definite match skips the row; the name-only guess waits for
      // the coordinates, so two branches of a chain are not merged.
      if (findSamePlace(candidate, known, { definiteOnly: willLookUp })) {
        result.skippedDuplicates += 1;
        continue;
      }

      let latitude = item.latitude ?? null;
      let longitude = item.longitude ?? null;
      let address = item.address ?? null;
      let countryCode = item.countryCode ?? null;
      let city: string | null = null;
      let googlePlaceId = item.googlePlaceId ?? null;

      if (willLookUp) {
        const hit = await this.lookupPlace(userId, { ...item, name }, bias, options?.language, deadline);
        if (hit) {
          latitude = hit.latitude;
          longitude = hit.longitude;
          address = address || hit.displayName;
          countryCode = countryCode || hit.countryCode;
          city = hit.city;
          googlePlaceId = googlePlaceId || hit.googlePlaceId;

          // The lookup may show this is a place already on the trip (or earlier in this batch).
          if (findSamePlace({ ...candidate, latitude, longitude, googlePlaceId, address }, known)) {
            result.skippedDuplicates += 1;
            continue;
          }
        } else if (findSamePlace(candidate, known)) {
          // Nothing found: fall back to the full rule, name-only guess included.
          result.skippedDuplicates += 1;
          continue;
        }
      }

      try {
        const created = await locationService.createLocation(
          userId,
          {
            tripId,
            name,
            address: address ?? undefined,
            countryCode: countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : undefined,
            city: city ?? undefined,
            latitude: latitude ?? undefined,
            longitude: longitude ?? undefined,
            notes: item.notes ?? undefined,
            googlePlaceId,
          },
          { skipOpeningHoursLookup: true }
        );
        result.createdIds.push(created.id);
        result.importedCount += 1;
        if (latitude === null || longitude === null) result.unresolvedCount += 1;
        known.push({
          id: created.id,
          name,
          address,
          googlePlaceId,
          latitude,
          longitude,
          googleMapsUrl: item.googleMapsUrl,
        });
      } catch (error) {
        result.failedCount += 1;
        logger.warn(
          `[GoogleMapsImport] Couldn't save "${name}": ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }

    return result;
  }
}

export const googleMapsImportService = new GoogleMapsImportService();
export default googleMapsImportService;
