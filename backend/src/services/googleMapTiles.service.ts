import axios from 'axios';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { decryptSecret } from '../security/encryption';
import { getUserIntegrations } from './_shared/userSettings';
import type {
  GoogleApiProbeStatus,
  GoogleMapType,
  GoogleMapsTestResult,
} from '../types/googleMaps.types';

const TILE_API_BASE = 'https://tile.googleapis.com/v1';
const SESSION_TIMEOUT_MS = 10_000;
const TILE_TIMEOUT_MS = 10_000;
const SESSION_REFRESH_BUFFER_MS = 60 * 60 * 1000; // Refresh 1 hour before expiry

// Subtle dark-mode roadmap style for Google Map Tiles API
const DARK_ROADMAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#1d2633' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#111827' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f172a' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#334155' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#475569' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1a2e25' }] },
];

interface CachedTileSession {
  session: string;
  expiresAt: number;
}

const MAX_SESSION_CACHE_ENTRIES = 500;
const ALLOWED_TILE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const sessionCache = new Map<string, CachedTileSession>();
const inFlightSessions = new Map<string, Promise<string>>();

function cacheKey(userId: number, mapType: GoogleMapType, theme: 'light' | 'dark'): string {
  return `${userId}:${mapType}:${theme}`;
}

function buildSessionPayload(mapType: GoogleMapType, theme: 'light' | 'dark') {
  if (mapType === 'hybrid') {
    return {
      mapType: 'satellite',
      layerTypes: ['layerRoadmap'],
      language: 'en-US',
      region: 'US',
      overlay: false,
    };
  }

  return {
    mapType,
    ...(mapType === 'terrain' ? { layerTypes: ['layerRoadmap'] } : {}),
    language: 'en-US',
    region: 'US',
    ...(mapType === 'roadmap' && theme === 'dark' ? { styles: DARK_ROADMAP_STYLES } : {}),
  };
}

class GoogleMapTilesService {
  invalidateUserSessions(userId: number): void {
    const prefix = `${userId}:`;
    for (const key of sessionCache.keys()) {
      if (key.startsWith(prefix)) {
        sessionCache.delete(key);
      }
    }
    for (const key of inFlightSessions.keys()) {
      if (key.startsWith(prefix)) {
        inFlightSessions.delete(key);
      }
    }
  }

  private async getOrCreateSession(
    userId: number,
    apiKey: string,
    mapType: GoogleMapType,
    theme: 'light' | 'dark'
  ): Promise<string> {
    const key = cacheKey(userId, mapType, theme);
    const cached = sessionCache.get(key);
    if (cached && cached.expiresAt - Date.now() > SESSION_REFRESH_BUFFER_MS) {
      return cached.session;
    }

    const existingPromise = inFlightSessions.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const createPromise = (async () => {
      const response = await axios.post<{ session?: string; expiry?: string }>(
        `${TILE_API_BASE}/createSession`,
        buildSessionPayload(mapType, theme),
        {
          params: { key: apiKey },
          headers: { 'Content-Type': 'application/json' },
          timeout: SESSION_TIMEOUT_MS,
        }
      );

      const session = response.data?.session;
      if (!session) {
        throw new AppError("Google Map Tiles API didn't return a session token.", 502);
      }

      const expiryEpochSec = Number(response.data?.expiry);
      const expiresAt = Number.isFinite(expiryEpochSec)
        ? expiryEpochSec * 1000
        : Date.now() + 12 * 60 * 60 * 1000;

      if (sessionCache.size >= MAX_SESSION_CACHE_ENTRIES) {
        const oldestKey = sessionCache.keys().next().value;
        if (oldestKey !== undefined) sessionCache.delete(oldestKey);
      }
      sessionCache.set(key, { session, expiresAt });
      return session;
    })().finally(() => {
      inFlightSessions.delete(key);
    });

    inFlightSessions.set(key, createPromise);
    return createPromise;
  }

  async getTile(
    userId: number,
    mapType: GoogleMapType,
    theme: 'light' | 'dark',
    z: number,
    x: number,
    y: number
  ): Promise<{ data: Buffer; contentType: string }> {
    const maxTileIndex = z >= 0 && z <= 22 ? 2 ** z : 0;
    if (
      !Number.isInteger(z) ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      z < 0 ||
      z > 22 ||
      x < 0 ||
      y < 0 ||
      x >= maxTileIndex ||
      y >= maxTileIndex
    ) {
      throw new AppError('Invalid tile coordinates.', 400);
    }

    const integrations = await getUserIntegrations(userId);
    const apiKey = decryptSecret(integrations.googleMapsApiKey);
    if (!apiKey) {
      throw new AppError('Google Maps API key is not configured.', 404);
    }

    try {
      const session = await this.getOrCreateSession(userId, apiKey, mapType, theme);
      const response = await axios.get<ArrayBuffer>(`${TILE_API_BASE}/2dtiles/${z}/${x}/${y}`, {
        params: { session, key: apiKey },
        responseType: 'arraybuffer',
        timeout: TILE_TIMEOUT_MS,
      });

      const rawType =
        typeof response.headers['content-type'] === 'string'
          ? response.headers['content-type'].split(';')[0].trim().toLowerCase()
          : '';
      const contentType = ALLOWED_TILE_MIMES.has(rawType) ? rawType : 'image/png';

      return {
        data: Buffer.from(response.data),
        contentType,
      };
    } catch (error) {
      if (axios.isAxiosError(error) && (error.response?.status === 400 || error.response?.status === 403)) {
        sessionCache.delete(cacheKey(userId, mapType, theme));
      }
      logger.warn(
        `[GoogleMapTiles] Tile fetch failed (user=${userId}, ${mapType}/${z}/${x}/${y}): ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw new AppError("Couldn't load Google Map tile.", 502);
    }
  }

  /**
   * Probe each Google Maps API (Geocoding, Places New, Routes v2, Map Tiles)
   * with a minimal request so the user knows exactly which APIs are enabled on their key.
   */
  async testApiKey(userId: number, overrideApiKey?: string): Promise<GoogleMapsTestResult> {
    let apiKey = overrideApiKey?.trim() || null;
    if (!apiKey) {
      const integrations = await getUserIntegrations(userId);
      apiKey = decryptSecret(integrations.googleMapsApiKey);
    }

    if (!apiKey) {
      throw new AppError('Enter a Google Maps API key before testing.', 400);
    }

    const result: GoogleMapsTestResult = {
      geocoding: 'error',
      places: 'error',
      routes: 'error',
      mapTiles: 'error',
      messages: {},
    };

    const classify = (err: unknown): { status: GoogleApiProbeStatus; message: string } => {
      if (axios.isAxiosError(err)) {
        const code = err.response?.status;
        const data = err.response?.data as { error?: { message?: string }; error_message?: string } | undefined;
        const msg = data?.error?.message || data?.error_message || err.message;
        if (code === 403 || code === 401) return { status: 'denied', message: msg };
        return { status: 'error', message: msg };
      }
      return { status: 'error', message: err instanceof Error ? err.message : 'Request failed' };
    };

    await Promise.all([
      // 1. Geocoding API
      axios
        .get<{ status?: string; error_message?: string }>(
          'https://maps.googleapis.com/maps/api/geocode/json',
          { params: { latlng: '48.8584,2.2945', key: apiKey }, timeout: 8_000 }
        )
        .then((res) => {
          if (res.data?.status === 'OK' || res.data?.status === 'ZERO_RESULTS') {
            result.geocoding = 'ok';
          } else if (res.data?.status === 'REQUEST_DENIED') {
            result.geocoding = 'denied';
            result.messages.geocoding = res.data.error_message || 'Geocoding API not enabled';
          } else {
            result.geocoding = 'error';
            result.messages.geocoding = res.data?.error_message || res.data?.status || 'Unexpected status';
          }
        })
        .catch((err) => {
          const c = classify(err);
          result.geocoding = c.status;
          result.messages.geocoding = c.message;
        }),

      // 2. Places API (New)
      axios
        .post(
          'https://places.googleapis.com/v1/places:searchText',
          { textQuery: 'Eiffel Tower', maxResultCount: 1 },
          {
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'places.id,places.displayName',
            },
            timeout: 8_000,
          }
        )
        .then(() => {
          result.places = 'ok';
        })
        .catch((err) => {
          const c = classify(err);
          result.places = c.status;
          result.messages.places = c.message;
        }),

      // 3. Routes API v2
      axios
        .post(
          'https://routes.googleapis.com/directions/v2:computeRoutes',
          {
            origin: { location: { latLng: { latitude: 48.8584, longitude: 2.2945 } } },
            destination: { location: { latLng: { latitude: 48.8606, longitude: 2.3376 } } },
            travelMode: 'WALK',
          },
          {
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'routes.distanceMeters',
            },
            timeout: 8_000,
          }
        )
        .then(() => {
          result.routes = 'ok';
        })
        .catch((err) => {
          const c = classify(err);
          result.routes = c.status;
          result.messages.routes = c.message;
        }),

      // 4. Map Tiles API
      axios
        .post(
          `${TILE_API_BASE}/createSession`,
          { mapType: 'roadmap', language: 'en-US', region: 'US' },
          { params: { key: apiKey }, headers: { 'Content-Type': 'application/json' }, timeout: 8_000 }
        )
        .then((res) => {
          if (res.data?.session) {
            result.mapTiles = 'ok';
          } else {
            result.mapTiles = 'error';
            result.messages.mapTiles = 'No session returned';
          }
        })
        .catch((err) => {
          const c = classify(err);
          result.mapTiles = c.status;
          result.messages.mapTiles = c.message;
        }),
    ]);

    return result;
  }

  _clearCacheForTesting(): void {
    sessionCache.clear();
  }
}

export const googleMapTilesService = new GoogleMapTilesService();
export default googleMapTilesService;
