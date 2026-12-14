import axios from 'axios';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import config from '../config';
import { AppError } from '../errors/errors';
import prisma from '../config/database';
import { RouteStep, isAxiosError } from '../types/prisma-helpers';
import { decryptSecret } from '../security/encryption';
import { findUserIntegrations, findUserPreferences, getUserIntegrations } from './_shared/userSettings';
import { calculateGoogleRoute, GoogleNoRouteError } from './googleRoutes.service';
import { createHash } from 'crypto';

function toJsonValue(geometry: number[][] | undefined): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (!geometry) return Prisma.JsonNull;
  return JSON.parse(JSON.stringify(geometry)) as Prisma.InputJsonValue;
}

const routeErrorSchema = z.object({
  error: z.object({
    message: z.string().optional(),
  }).optional(),
}).passthrough();

function parseGeometry(value: Prisma.JsonValue | null): number[][] | null {
  if (!value || !Array.isArray(value)) return null;
  return value as number[][];
}

interface RouteCoordinates {
  latitude: number;
  longitude: number;
}

// GeoJSON response format from /v2/directions/{profile}/geojson endpoint
interface OpenRouteServiceResponse {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: {
      segments: Array<{
        distance: number;
        duration: number;
        steps: RouteStep[];
      }>;
      summary: {
        distance: number; // in meters
        duration: number; // in seconds
      };
    };
    geometry: {
      coordinates: number[][]; // Array of [longitude, latitude]
      type: 'LineString';
    };
  }>;
}

interface RouteResult {
  distance: number; // in kilometers
  duration: number; // in minutes
  haversineDistance: number; // fallback distance in kilometers
  source: 'route' | 'haversine';
  geometry?: number[][]; // Array of [longitude, latitude] coordinates
}

interface RouteCacheEntry {
  id: number;
  fromLat: number;
  fromLon: number;
  toLat: number;
  toLon: number;
  distance: number; // in kilometers
  duration: number; // in minutes
  profile: string;
  routeGeometry?: number[][] | null; // JSON field with coordinates
  createdAt: Date;
  updatedAt: Date;
}

/**
 * What a trip's routing may use, resolved once per request with
 * {@link RoutingService.getRoutingContextForTrip}. It always comes from the trip OWNER's settings,
 * never from whoever is viewing: a collaborator sees the same routes the owner would.
 */
export interface RoutingContext {
  /** The owner's Google Maps key, set only when the owner chose Google routing and the key decrypts. */
  googleApiKey: string | null;
  /** The owner's OpenRouteService key, else the server's. */
  openRouteServiceKey: string | null;
}

/** A context that can only use cached routes and straight-line estimates. */
export const NO_ROUTING: RoutingContext = { googleApiKey: null, openRouteServiceKey: null };

/** True when a live routing call is possible (Google or OpenRouteService). */
export function isRoutingConfigured(context: RoutingContext): boolean {
  return Boolean(context.googleApiKey || context.openRouteServiceKey);
}

type RouteProvider = 'openrouteservice' | 'google';

/** How long a failing Google key is skipped, and how many keys the memory holds. */
const GOOGLE_FAILURE_TTL_MS = 5 * 60 * 1000;
const GOOGLE_FAILURE_MAX_ENTRIES = 500;

const googleErrorBodySchema = z.object({
  error: z.object({
    message: z.string().optional(),
    details: z.array(z.object({ reason: z.string().optional() }).passthrough()).optional(),
  }).passthrough().optional(),
}).passthrough();

/** Google answers a bad or expired API key with HTTP 400, not 401 or 403. */
function isGoogleKeyRejection(body: unknown): boolean {
  const parsed = googleErrorBodySchema.safeParse(body);
  if (!parsed.success) return false;
  const error = parsed.data.error;
  if (error?.details?.some((d) => d.reason === 'API_KEY_INVALID' || d.reason === 'API_KEY_EXPIRED')) return true;
  return /api key (not valid|expired)/i.test(error?.message ?? '');
}

/** HTTP statuses that mean "this key or quota is broken", not "this pair can't be routed". */
function isKeyWideGoogleFailure(error: unknown): boolean {
  if (error instanceof GoogleNoRouteError) return false;
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === undefined) return true; // timeout or network error
    if (status === 400) return isGoogleKeyRejection(error.response?.data);
    return status === 401 || status === 403 || status === 429 || status >= 500;
  }
  return false;
}

class RoutingService {
  private readonly API_KEY = config.openRouteService.apiKey;
  private readonly API_URL = config.openRouteService.url ?? 'https://api.openrouteservice.org';
  private readonly CACHE_DAYS = 30; // Cache routes for 30 days
  /** Google keys that recently failed, as a hash of the key (never the key) to the time to retry. */
  private readonly googleFailures = new Map<string, number>();

  private googleFailureKey(apiKey: string): string {
    return createHash('sha256').update(apiKey).digest('hex').slice(0, 16);
  }

  private isGoogleSuspended(apiKey: string): boolean {
    const key = this.googleFailureKey(apiKey);
    const until = this.googleFailures.get(key);
    if (until === undefined) return false;
    if (until <= Date.now()) {
      this.googleFailures.delete(key);
      return false;
    }
    return true;
  }

  private suspendGoogle(apiKey: string): void {
    const now = Date.now();
    if (this.googleFailures.size >= GOOGLE_FAILURE_MAX_ENTRIES) {
      for (const [key, until] of this.googleFailures) {
        if (until <= now) this.googleFailures.delete(key);
      }
      // Still full of live entries: drop the oldest so the map stays bounded.
      while (this.googleFailures.size >= GOOGLE_FAILURE_MAX_ENTRIES) {
        const oldest = this.googleFailures.keys().next().value;
        if (oldest === undefined) break;
        this.googleFailures.delete(oldest);
      }
    }
    this.googleFailures.set(this.googleFailureKey(apiKey), now + GOOGLE_FAILURE_TTL_MS);
  }

  private resolveOrsKey(encryptedOwnerKey: string | null | undefined): string | null {
    const serverKey = this.API_KEY?.trim() || null;
    return decryptSecret(encryptedOwnerKey)?.trim() || serverKey;
  }

  /**
   * The OpenRouteService key for a trip: its owner's own key from Settings, else the server's
   * key, else null. Never throws: a trip still loads when the stored key can't be read.
   */
  async getApiKeyForTrip(tripId: number): Promise<string | null> {
    const serverKey = this.API_KEY?.trim() || null;
    try {
      const trip = await prisma.trip.findUnique({ where: { id: tripId }, select: { userId: true } });
      if (!trip) return serverKey;
      const integrations = await getUserIntegrations(trip.userId);
      return this.resolveOrsKey(integrations.openrouteserviceApiKey);
    } catch (error) {
      console.warn(
        `[Routing Service] Couldn't read the trip owner's API key, using the server key: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
      return serverKey;
    }
  }

  /**
   * Everything a trip's routing needs, from the trip owner's settings. Resolve it once per request
   * and pass it to every {@link calculateRoute} call. Never throws; each key is decrypted on its
   * own, so an unreadable Google key still leaves the OpenRouteService key usable.
   */
  async getRoutingContextForTrip(tripId: number): Promise<RoutingContext> {
    const serverKey = this.API_KEY?.trim() || null;
    const fallback: RoutingContext = { googleApiKey: null, openRouteServiceKey: serverKey };
    try {
      const trip = await prisma.trip.findUnique({ where: { id: tripId }, select: { userId: true } });
      if (!trip) return fallback;
      const [integrations, prefs] = await Promise.all([
        findUserIntegrations(trip.userId),
        findUserPreferences(trip.userId),
      ]);

      let openRouteServiceKey = serverKey;
      try {
        openRouteServiceKey = this.resolveOrsKey(integrations?.openrouteserviceApiKey);
      } catch (error) {
        console.warn(
          `[Routing Service] Couldn't read the trip owner's OpenRouteService key, using the server key: ${error instanceof Error ? error.message : 'Unknown error'}`
        );
      }

      let googleApiKey: string | null = null;
      if (prefs?.routingProvider === 'google') {
        try {
          googleApiKey = decryptSecret(integrations?.googleMapsApiKey)?.trim() || null;
        } catch (error) {
          console.warn(
            `[Routing Service] Couldn't read the trip owner's Google key: ${error instanceof Error ? error.message : 'Unknown error'}`
          );
        }
      }
      return { googleApiKey, openRouteServiceKey };
    } catch (error) {
      console.warn(
        `[Routing Service] Couldn't read the trip owner's routing settings, using the server key: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
      return fallback;
    }
  }

  /**
   * Calculate route distance and duration between two points.
   *
   * Order: Google cache, live Google (owner chose Google), OpenRouteService cache, live
   * OpenRouteService, then the Haversine estimate. A failed Google call falls through to the
   * OpenRouteService steps rather than skipping them.
   *
   * The route cache is shared by all users: it holds only road data for a pair of points, which
   * does not depend on whose key fetched it.
   *
   * If OpenRouteService refuses the context's key (401, 403 or 429, for example an owner key that
   * is invalid, expired or out of quota), the call is retried once with the server's key when that
   * exists and is a different key. Other errors are not retried.
   *
   * @param context - from {@link getRoutingContextForTrip}; {@link NO_ROUTING} makes no live call
   */
  async calculateRoute(
    from: RouteCoordinates,
    to: RouteCoordinates,
    profile: 'driving-car' | 'cycling-regular' | 'foot-walking',
    context: RoutingContext
  ): Promise<RouteResult> {
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Routing Service] calculateRoute called: profile=${profile}, from=(${from.latitude}, ${from.longitude}), to=(${to.latitude}, ${to.longitude})`);
    }
    const { googleApiKey, openRouteServiceKey: apiKey } = context;

    const fromCache = async (provider: RouteProvider): Promise<RouteResult | null> => {
      const cached = await this.getCachedRoute(from, to, profile, provider);
      if (!cached) return null;
      if (process.env.NODE_ENV === 'development') {
        console.log(`[Routing Service] Using cached route (provider=${provider})`);
      }
      return {
        distance: cached.distance,
        duration: cached.duration,
        haversineDistance: this.calculateHaversineDistance(from, to),
        source: 'route',
        geometry: cached.routeGeometry ?? undefined,
      };
    };

    if (googleApiKey) {
      const cachedGoogle = await fromCache('google');
      if (cachedGoogle) return cachedGoogle;

      if (!this.isGoogleSuspended(googleApiKey)) {
        try {
          const routeData = await calculateGoogleRoute(googleApiKey, from, to, profile);
          await this.cacheRoute(from, to, routeData.distance, routeData.duration, profile, routeData.geometry, 'google');
          return {
            distance: routeData.distance,
            duration: routeData.duration,
            haversineDistance: this.calculateHaversineDistance(from, to),
            source: 'route',
            geometry: routeData.geometry,
          };
        } catch (error: unknown) {
          const keyWide = isKeyWideGoogleFailure(error);
          if (keyWide) this.suspendGoogle(googleApiKey);
          console.warn(
            `[Routing Service] Google Routes API call failed${keyWide ? ' (pausing Google for a few minutes)' : ''}: ${error instanceof Error ? error.message : 'Unknown error'}. Falling back to OpenRouteService/Haversine.`
          );
        }
      }
    }

    const cachedOrs = await fromCache('openrouteservice');
    if (cachedOrs) return cachedOrs;

    // Try to fetch from OpenRouteService
    if (apiKey) {
      if (process.env.NODE_ENV === 'development') {
        console.log(`[Routing Service] API key configured, fetching from OpenRouteService...`);
      }
      const serverKey = this.API_KEY?.trim() || null;
      let keyInUse = apiKey;
      let retriedWithServerKey = false;
      for (;;) {
        try {
          const routeData = await this.fetchRouteFromAPI(from, to, profile, keyInUse);
          const hasGeometry = routeData.geometry && routeData.geometry.length > 0;
          if (process.env.NODE_ENV === 'development') {
            console.log(`[Routing Service] API response received: distance=${routeData.distance.toFixed(2)}km, hasGeometry=${hasGeometry}, points=${hasGeometry ? routeData.geometry!.length : 0}`);
          }

          // Cache the result
          await this.cacheRoute(from, to, routeData.distance, routeData.duration, profile, routeData.geometry, 'openrouteservice');

          return {
            distance: routeData.distance,
            duration: routeData.duration,
            haversineDistance: this.calculateHaversineDistance(from, to),
            source: 'route',
            geometry: routeData.geometry,
          };
        } catch (error: unknown) {
          const status = this.keyRejectionStatus(error);
          if (status !== null && !retriedWithServerKey && serverKey && serverKey !== keyInUse) {
            // The trip owner's key is invalid, expired or out of quota: the server's may still work.
            console.warn(`[Routing Service] The key for this trip was refused (status: ${status}), retrying with the server key`);
            keyInUse = serverKey;
            retriedWithServerKey = true;
            continue;
          }
          if (isAxiosError(error)) {
            const parsed = routeErrorSchema.safeParse(error.response?.data);
            const errorMsg = (parsed.success ? parsed.data.error?.message : undefined) ?? error.message;
            const statusCode = error.response?.status ?? 'N/A';
            console.warn(`[Routing Service] API call failed (status: ${statusCode}): ${errorMsg}`);
          } else if (error instanceof Error) {
            console.warn(`[Routing Service] API call failed: ${error.message}`);
          } else {
            console.warn('[Routing Service] API call failed: Unknown error');
          }
          console.warn('[Routing Service] Falling back to Haversine formula');
          break;
        }
      }
    } else {
      console.warn('[Routing Service] No API key configured (in the trip owner\'s settings or OPENROUTESERVICE_API_KEY), using Haversine formula');
    }

    // Fallback to Haversine
    const haversineDistance = this.calculateHaversineDistance(from, to);
    return {
      distance: haversineDistance,
      duration: this.estimateDuration(haversineDistance, profile),
      haversineDistance,
      source: 'haversine',
    };
  }

  /**
   * The HTTP status when an error means OpenRouteService refused the key (401, 403 or 429), else
   * null. `fetchRouteFromAPI` folds 401 and 403 into an AppError 401 and keeps 429 as an AppError 429.
   */
  private keyRejectionStatus(error: unknown): number | null {
    const status = error instanceof AppError ? error.statusCode : isAxiosError(error) ? error.response?.status : undefined;
    return status === 401 || status === 403 || status === 429 ? status : null;
  }

  /**
   * Fetch route from OpenRouteService API
   */
  private async fetchRouteFromAPI(
    from: RouteCoordinates,
    to: RouteCoordinates,
    profile: string,
    apiKey: string
  ): Promise<{ distance: number; duration: number; geometry?: number[][] }> {
    // Use geojson endpoint to get coordinates array instead of encoded polyline
    const url = `${this.API_URL}/v2/directions/${profile}/geojson`;

    // OpenRouteService expects coordinates as [longitude, latitude]
    const coordinates = [
      [from.longitude, from.latitude],
      [to.longitude, to.latitude],
    ];

    if (process.env.NODE_ENV === 'development') {
      console.log(`[Routing Service] Calling API: ${url}`);
      console.log(`[Routing Service] Request coordinates: ${JSON.stringify(coordinates)}`);
    }

    // Check for identical start/end coordinates (can't route to same point)
    if (from.latitude === to.latitude && from.longitude === to.longitude) {
      console.warn(`[Routing Service] Start and end coordinates are identical (${from.latitude}, ${from.longitude}), cannot calculate route`);
      throw new Error('Start and end coordinates are identical');
    }

    try {
      const response = await axios.post<OpenRouteServiceResponse>(
        url,
        { coordinates },
        {
          headers: {
            'Authorization': apiKey,
            'Content-Type': 'application/json',
          },
          timeout: 10000, // 10 second timeout
        }
      );

      if (process.env.NODE_ENV === 'development') {
        console.log(`[Routing Service] API response status: ${response.status}`);
      }

      // GeoJSON format: features[0] contains the route
      if (!response.data.features || response.data.features.length === 0) {
        console.warn('[Routing Service] API returned empty features array');
        throw new Error('No routes found in response');
      }

      const feature = response.data.features[0];
      const geometryCoords = feature.geometry?.coordinates;
      const summary = feature.properties?.summary;

      // Calculate summary from segments if not directly available
      let distance = 0;
      let duration = 0;
      if (summary) {
        distance = summary.distance;
        duration = summary.duration;
      } else if (feature.properties?.segments) {
        // Sum up all segments
        for (const segment of feature.properties.segments) {
          distance += segment.distance;
          duration += segment.duration;
        }
      }

      if (process.env.NODE_ENV === 'development') {
        console.log(`[Routing Service] Route summary: distance=${distance}m, duration=${duration}s, geometry type=${feature.geometry?.type}, coords count=${geometryCoords?.length || 0}`);
      }

      return {
        distance: distance / 1000, // Convert meters to kilometers
        duration: duration / 60, // Convert seconds to minutes
        geometry: geometryCoords, // Array of [longitude, latitude]
      };
    } catch (error: unknown) {
      if (isAxiosError(error)) {
        const errorMessage = error.message;

        // Log error details including coordinates to help debug 404 errors
        console.error(`[Routing Service] API error details:`, {
          status: error.response?.status,
          statusText: error.response?.statusText,
          message: errorMessage,
          url: url,
          coordinates: coordinates,
        });

        if (error.response?.status === 401 || error.response?.status === 403) {
          throw new AppError("OpenRouteService didn't accept that API key. Check it and try again.", 401);
        }
        if (error.response?.status === 429) {
          throw new AppError('OpenRouteService is limiting requests. Try again in a minute.', 429);
        }
        throw new Error(`OpenRouteService API error: ${errorMessage}`);
      } else if (error instanceof Error) {
        console.error(`[Routing Service] API error: ${error.message}`);
        throw new Error(`OpenRouteService API error: ${error.message}`);
      } else {
        console.error('[Routing Service] API error: Unknown error');
        throw new Error('OpenRouteService API error: Unknown error');
      }
    }
  }

  /**
   * Calculate straight-line distance using Haversine formula
   * Returns distance in kilometers
   */
  private calculateHaversineDistance(from: RouteCoordinates, to: RouteCoordinates): number {
    const R = 6371; // Earth's radius in kilometers
    const dLat = this.toRad(to.latitude - from.latitude);
    const dLon = this.toRad(to.longitude - from.longitude);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(from.latitude)) *
        Math.cos(this.toRad(to.latitude)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Convert degrees to radians
   */
  private toRad(degrees: number): number {
    return (degrees * Math.PI) / 180;
  }

  /**
   * Estimate duration based on distance and travel mode
   * Returns duration in minutes
   */
  private estimateDuration(distanceKm: number, profile: string): number {
    // Average speeds in km/h
    const speeds: Record<string, number> = {
      'driving-car': 80,
      'cycling-regular': 20,
      'foot-walking': 5,
    };

    const speed = speeds[profile] ?? 80;
    return (distanceKm / speed) * 60; // Convert hours to minutes
  }

  /**
   * Get cached route from database
   */
  private async getCachedRoute(
    from: RouteCoordinates,
    to: RouteCoordinates,
    profile: string,
    provider: 'openrouteservice' | 'google' = 'openrouteservice'
  ): Promise<RouteCacheEntry | null> {
    // Find routes within a small tolerance (0.001 degrees ~ 100 meters)
    const tolerance = 0.001;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.CACHE_DAYS);

    try {
      const cached = await prisma.routeCache.findFirst({
        where: {
          profile,
          provider,
          fromLat: {
            gte: from.latitude - tolerance,
            lte: from.latitude + tolerance,
          },
          fromLon: {
            gte: from.longitude - tolerance,
            lte: from.longitude + tolerance,
          },
          toLat: {
            gte: to.latitude - tolerance,
            lte: to.latitude + tolerance,
          },
          toLon: {
            gte: to.longitude - tolerance,
            lte: to.longitude + tolerance,
          },
          createdAt: {
            gte: cutoffDate,
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      if (cached) {
        return {
          id: cached.id,
          fromLat: parseFloat(cached.fromLat.toString()),
          fromLon: parseFloat(cached.fromLon.toString()),
          toLat: parseFloat(cached.toLat.toString()),
          toLon: parseFloat(cached.toLon.toString()),
          distance: parseFloat(cached.distance.toString()),
          duration: parseFloat(cached.duration.toString()),
          profile: cached.profile,
          routeGeometry: parseGeometry(cached.routeGeometry),
          createdAt: cached.createdAt,
          updatedAt: cached.updatedAt,
        };
      }

      return null;
    } catch (error) {
      console.warn('[Routing Service] Error checking cache:', error);
      return null;
    }
  }

  /**
   * Cache a route in the database
   */
  private async cacheRoute(
    from: RouteCoordinates,
    to: RouteCoordinates,
    distance: number,
    duration: number,
    profile: string,
    geometry?: number[][],
    provider: 'openrouteservice' | 'google' = 'openrouteservice'
  ): Promise<void> {
    try {
      await prisma.routeCache.upsert({
        where: {
          route_cache_coords_profile_provider_unique: {
            fromLat: from.latitude,
            fromLon: from.longitude,
            toLat: to.latitude,
            toLon: to.longitude,
            profile,
            provider,
          },
        },
        update: {
          distance,
          duration,
          routeGeometry: toJsonValue(geometry),
          // Cache age is read from createdAt, so a refreshed route has to restart it. Otherwise an
          // expired row stays expired and every later request spends the key's quota again.
          createdAt: new Date(),
        },
        create: {
          fromLat: from.latitude,
          fromLon: from.longitude,
          toLat: to.latitude,
          toLon: to.longitude,
          distance,
          duration,
          profile,
          provider,
          routeGeometry: toJsonValue(geometry),
        },
      });
    } catch (error) {
      console.warn('[Routing Service] Error caching route:', error);
      // Don't throw - caching failure shouldn't break the request
    }
  }

  /**
   * Clean up old cache entries (call periodically)
   */
  async cleanupCache(): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.CACHE_DAYS);

    try {
      const result = await prisma.routeCache.deleteMany({
        where: {
          createdAt: {
            lt: cutoffDate,
          },
        },
      });

      if (process.env.NODE_ENV === 'development') {
        console.log(`[Routing Service] Cleaned up ${result.count} old cache entries`);
      }
      return result.count;
    } catch (error) {
      console.error('[Routing Service] Error cleaning cache:', error);
      return 0;
    }
  }
}

export default new RoutingService();
