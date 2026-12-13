import prisma from '../config/database';
import { AppError } from '../errors/errors';
import { verifyTripAccessWithPermission } from './_shared/tripAccess';
import geocodingService, { parseGoogleMapsUrl } from './geocoding.service';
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
const MAX_GEOCODE_PER_COMMIT = 50;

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
      const loc = (props.location && typeof props.location === 'object'
        ? props.location
        : {}) as Record<string, unknown>;
      const geom = (feature.geometry && typeof feature.geometry === 'object'
        ? feature.geometry
        : {}) as { coordinates?: unknown };

      let latitude: number | null = null;
      let longitude: number | null = null;
      if (Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        const lng = Number(geom.coordinates[0]);
        const lat = Number(geom.coordinates[1]);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lng) <= 180 &&
          (lat !== 0 || lng !== 0)
        ) {
          latitude = lat;
          longitude = lng;
        }
      }

      const name =
        (typeof loc.name === 'string' && loc.name.trim()) ||
        (typeof props.Title === 'string' && props.Title.trim()) ||
        (typeof props.title === 'string' && props.title.trim()) ||
        null;

      if (!name) continue;

      const address =
        (typeof loc.address === 'string' && loc.address.trim()) ||
        (typeof props.address === 'string' && props.address.trim()) ||
        null;

      const rawCountry =
        (typeof loc.country_code === 'string' && loc.country_code.trim().toUpperCase()) || null;
      const countryCode = rawCountry && /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

      const googleMapsUrl =
        (typeof props['Google Maps URL'] === 'string' && props['Google Maps URL'].trim()) ||
        (typeof props.google_maps_url === 'string' && props.google_maps_url.trim()) ||
        null;

      const notes =
        (typeof props.Comment === 'string' && props.Comment.trim()) ||
        (typeof props.Note === 'string' && props.Note.trim()) ||
        null;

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

class GoogleMapsImportService {
  async previewTakeoutImport(
    userId: number,
    tripId: number,
    content: string,
    filename: string
  ): Promise<{ places: TakeoutParsedPlace[]; total: number; duplicateCount: number }> {
    await verifyTripAccessWithPermission(userId, tripId, 'edit');

    const parsed = parseGoogleTakeoutFile(content, filename);
    const existing = await prisma.location.findMany({
      where: { tripId },
      select: { name: true, googlePlaceId: true },
    });

    const existingNames = new Set(existing.map((l) => l.name.trim().toLowerCase()));
    const existingPlaceIds = new Set(
      existing.map((l) => l.googlePlaceId).filter((id): id is string => Boolean(id))
    );

    const places: TakeoutParsedPlace[] = parsed.map((p, index) => {
      const isDuplicate =
        (p.googlePlaceId ? existingPlaceIds.has(p.googlePlaceId) : false) ||
        existingNames.has(p.name.trim().toLowerCase());
      const hasCoords = typeof p.latitude === 'number' && typeof p.longitude === 'number';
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
        needsGeocoding: !hasCoords,
      };
    });

    return {
      places,
      total: places.length,
      duplicateCount: places.filter((p) => p.isDuplicate).length,
    };
  }

  async commitTakeoutImport(
    userId: number,
    tripId: number,
    places: Array<{
      name: string;
      address?: string | null;
      countryCode?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      notes?: string | null;
      googleMapsUrl?: string | null;
      googlePlaceId?: string | null;
    }>,
    options?: { resolveMissingCoordinates?: boolean }
  ) {
    await verifyTripAccessWithPermission(userId, tripId, 'edit');

    const existing = await prisma.location.findMany({
      where: { tripId },
      select: { name: true, googlePlaceId: true },
    });
    const existingNames = new Set(existing.map((l) => l.name.trim().toLowerCase()));
    const existingPlaceIds = new Set(
      existing.map((l) => l.googlePlaceId).filter((id): id is string => Boolean(id))
    );

    let importedCount = 0;
    let skippedDuplicates = 0;
    let geocodeCount = 0;
    const createdIds: number[] = [];

    for (const item of places) {
      const name = item.name.trim();
      if (!name) continue;

      if (
        (item.googlePlaceId && existingPlaceIds.has(item.googlePlaceId)) ||
        existingNames.has(name.toLowerCase())
      ) {
        skippedDuplicates += 1;
        continue;
      }

      let latitude = item.latitude ?? null;
      let longitude = item.longitude ?? null;
      let address = item.address ?? null;
      let countryCode = item.countryCode ?? null;
      let city: string | null = null;
      let googlePlaceId = item.googlePlaceId ?? null;

      if (
        options?.resolveMissingCoordinates &&
        (latitude === null || longitude === null) &&
        geocodeCount < MAX_GEOCODE_PER_COMMIT
      ) {
        geocodeCount += 1;
        try {
          if (item.googleMapsUrl) {
            const resolved = await geocodingService.resolveGoogleMapsUrl(userId, item.googleMapsUrl);
            latitude = resolved.latitude;
            longitude = resolved.longitude;
            address = address || resolved.displayName;
            countryCode = countryCode || resolved.address?.countryCode || null;
            city = resolved.address?.city || null;
            googlePlaceId = googlePlaceId || resolved.googlePlaceId || null;
          } else {
            const search = await geocodingService.searchPlaces(userId, name, { limit: 1 });
            if (search.results[0]) {
              const hit = search.results[0];
              latitude = hit.latitude;
              longitude = hit.longitude;
              address = address || hit.displayName;
              countryCode = countryCode || hit.address?.countryCode || null;
              city = hit.address?.city || null;
              googlePlaceId = googlePlaceId || hit.googlePlaceId || null;
            }
          }
        } catch {
          // Non-fatal: still import the place without coordinates
        }
      }

      if (googlePlaceId && existingPlaceIds.has(googlePlaceId)) {
        skippedDuplicates += 1;
        continue;
      }

      const created = await prisma.location.create({
        data: {
          tripId,
          name: name.slice(0, 500),
          address,
          countryCode: countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : null,
          city,
          latitude,
          longitude,
          notes: item.notes ?? null,
          googlePlaceId,
        },
        select: { id: true },
      });

      createdIds.push(created.id);
      importedCount += 1;
      existingNames.add(name.toLowerCase());
      if (googlePlaceId) existingPlaceIds.add(googlePlaceId);
    }

    return { importedCount, skippedDuplicates, createdIds };
  }
}

export const googleMapsImportService = new GoogleMapsImportService();
export default googleMapsImportService;
