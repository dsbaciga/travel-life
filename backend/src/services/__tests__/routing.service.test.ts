/**
 * Routing Service Tests
 *
 * Test cases:
 * - RTE-001: calculateRoute fetches route from OpenRouteService API
 * - RTE-002: calculateRoute uses cached route when available
 * - RTE-003: calculateRoute falls back to Haversine when API key not configured
 * - RTE-004: calculateRoute falls back to Haversine when API call fails
 * - RTE-005: calculateRoute throws on identical start/end coordinates
 * - RTE-006: calculateRoute throws on invalid API key (401/403)
 * - RTE-007: calculateRoute throws on rate limit (429)
 * - RTE-008: Haversine calculation returns correct distances
 * - RTE-009: Duration estimation varies by travel profile
 * - RTE-010: cleanupCache removes old cache entries
 * - RTE-011: Route cache includes geometry data
 * - RTE-012: calculateRoute uses different profiles (driving, cycling, walking)
 * - RTE-013: getApiKeyForTrip uses the trip owner's key, then the server key, then null
 * - RTE-014: calculateRoute sends the key it was given, and calls nothing without one
 * - RTE-015: The route cache does not depend on the key, and a refreshed entry restarts its age
 * - RTE-018: A refused OpenRouteService key (401/403/429) is retried once with the server key before the estimate
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// Mock @prisma/client BEFORE any imports that depend on it
jest.mock('@prisma/client', () => {
  class MockDecimal {
    private value: string;
    constructor(value: string | number) {
      this.value = String(value);
    }
    toString(): string { return this.value; }
    toNumber(): number { return parseFloat(this.value); }
    valueOf(): number { return this.toNumber(); }
  }
  return {
    Prisma: { Decimal: MockDecimal },
  };
});

// Mock the database config
const mockPrisma = {
  routeCache: {
    findFirst: jest.fn(),
    create: jest.fn(),
    upsert: jest.fn(),
    deleteMany: jest.fn(),
  },
  trip: { findUnique: jest.fn() },
  user: { findUnique: jest.fn() },
  userIntegrations: { findUnique: jest.fn(), upsert: jest.fn() },
  userPreferences: { findUnique: jest.fn(), upsert: jest.fn() },
};

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: mockPrisma,
}));

// Mock config
const SERVER_KEY = 'test-ors-api-key';
jest.mock('../../config', () => {
  const config = {
    openRouteService: {
      apiKey: 'test-ors-api-key',
      url: 'https://api.openrouteservice.org',
    },
    jwt: { secret: 'test-jwt-secret' },
  };
  return { __esModule: true, default: config, config };
});

// Mock axios
jest.mock('axios');
import axios from 'axios';
const mockAxios = axios as jest.Mocked<typeof axios>;

// Import the service after all mocks
import routingService, { NO_ROUTING, isRoutingConfigured, type RoutingContext } from '../routing.service';
import config from '../../config';
import { encryptSecret } from '../../security/encryption';

/** A routing context with only an OpenRouteService key. */
const ors = (key: string | null): RoutingContext => ({ googleApiKey: null, openRouteServiceKey: key });

const OWNER_ID = 7;
const TRIP_ID = 100;

describe('RoutingService', () => {
  const fromCoords = { latitude: 40.7580, longitude: -73.9855 }; // Times Square, NYC
  const toCoords = { latitude: 40.7484, longitude: -73.9857 };   // Empire State Building

  // Known far-apart locations for Haversine testing
  const newYork = { latitude: 40.7128, longitude: -74.0060 };
  const losAngeles = { latitude: 34.0522, longitude: -118.2437 };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('calculateRoute', () => {
    it('RTE-001: fetches route from OpenRouteService API', async () => {
      // No cache
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockPrisma.routeCache.create.mockResolvedValue({});

      // Mock API response (GeoJSON format)
      mockAxios.post.mockResolvedValue({
        status: 200,
        data: {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: {
              summary: {
                distance: 1200, // meters
                duration: 480,  // seconds
              },
              segments: [{
                distance: 1200,
                duration: 480,
                steps: [],
              }],
            },
            geometry: {
              type: 'LineString',
              coordinates: [
                [-73.9855, 40.7580],
                [-73.9860, 40.7520],
                [-73.9857, 40.7484],
              ],
            },
          }],
        },
      });

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(SERVER_KEY));

      expect(result.source).toBe('route');
      expect(result.distance).toBeCloseTo(1.2, 1); // 1200m = 1.2km
      expect(result.duration).toBeCloseTo(8, 0); // 480s = 8min
      expect(result.haversineDistance).toBeGreaterThan(0);
      expect(result.geometry).toBeDefined();
      expect(result.geometry).toHaveLength(3);
    });

    it('RTE-002: uses cached route when available', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue({
        id: 1,
        fromLat: 40.7580,
        fromLon: -73.9855,
        toLat: 40.7484,
        toLon: -73.9857,
        distance: 1.5,
        duration: 10,
        profile: 'driving-car',
        routeGeometry: [[-73.9855, 40.7580], [-73.9857, 40.7484]],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(SERVER_KEY));

      expect(result.source).toBe('route');
      expect(result.distance).toBe(1.5);
      expect(result.duration).toBe(10);
      // Should NOT call the API
      expect(mockAxios.post).not.toHaveBeenCalled();
    });

    it('RTE-003: falls back to Haversine when API call fails', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);

      // API fails
      const error = new Error('Service unavailable') as Error & {
        isAxiosError: boolean;
        response: { status: number; statusText: string; data: unknown };
        message: string;
      };
      error.isAxiosError = true;
      error.response = { status: 500, statusText: 'Internal Server Error', data: {} };
      mockAxios.post.mockRejectedValue(error);

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(SERVER_KEY));

      expect(result.source).toBe('haversine');
      expect(result.distance).toBeGreaterThan(0);
      expect(result.haversineDistance).toBe(result.distance);
      expect(result.geometry).toBeUndefined();
    });

    it('RTE-004: Haversine gives correct approximate distances', async () => {
      // Force Haversine by having no API key
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);

      // API fails to force haversine
      mockAxios.post.mockRejectedValue(new Error('unavailable'));

      const result = await routingService.calculateRoute(newYork, losAngeles, 'driving-car', ors(SERVER_KEY));

      // NYC to LA is approximately 3944 km straight line
      expect(result.source).toBe('haversine');
      expect(result.distance).toBeGreaterThan(3500);
      expect(result.distance).toBeLessThan(4500);
    });

    it('RTE-005: estimates duration based on profile', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockAxios.post.mockRejectedValue(new Error('unavailable'));

      const carResult = await routingService.calculateRoute(
        newYork, losAngeles, 'driving-car', ors(SERVER_KEY)
      );
      const walkResult = await routingService.calculateRoute(
        newYork, losAngeles, 'foot-walking', ors(SERVER_KEY)
      );

      // Walking should take much longer than driving
      expect(walkResult.duration).toBeGreaterThan(carResult.duration);
      // Walking speed is 5km/h, driving is 80km/h, so ~16x longer
      expect(walkResult.duration / carResult.duration).toBeGreaterThan(10);
    });

    it('RTE-006: caches the route result from API', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockPrisma.routeCache.upsert.mockResolvedValue({});

      mockAxios.post.mockResolvedValue({
        status: 200,
        data: {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: {
              summary: { distance: 1200, duration: 480 },
              segments: [{ distance: 1200, duration: 480, steps: [] }],
            },
            geometry: {
              type: 'LineString',
              coordinates: [[-73.9855, 40.7580], [-73.9857, 40.7484]],
            },
          }],
        },
      });

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(SERVER_KEY));

      // Cache writes go through upsert (not create) so concurrent identical
      // route requests cannot trip the unique constraint.
      expect(mockPrisma.routeCache.create).not.toHaveBeenCalled();
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            route_cache_coords_profile_provider_unique: {
              fromLat: fromCoords.latitude,
              fromLon: fromCoords.longitude,
              toLat: toCoords.latitude,
              toLon: toCoords.longitude,
              profile: 'driving-car',
              provider: 'openrouteservice',
            },
          },
          create: expect.objectContaining({
            fromLat: fromCoords.latitude,
            fromLon: fromCoords.longitude,
            toLat: toCoords.latitude,
            toLon: toCoords.longitude,
            profile: 'driving-car',
            // API reports metres/seconds; the service stores km/minutes.
            distance: 1.2,
            duration: 8,
          }),
          update: expect.objectContaining({
            // API reports metres/seconds; the service stores km/minutes.
            distance: 1.2,
            duration: 8,
          }),
        })
      );
    });

    it('RTE-007: handles identical start/end coordinates', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);

      // API should reject identical coordinates
      const identicalError = new Error('Start and end coordinates are identical');
      mockAxios.post.mockRejectedValue(identicalError);

      // Should fall back to haversine (distance ~ 0)
      const result = await routingService.calculateRoute(fromCoords, fromCoords, 'driving-car', ors(SERVER_KEY));

      expect(result.source).toBe('haversine');
      expect(result.distance).toBeLessThan(0.001); // Essentially 0
    });

    it('RTE-008: sends correct request to API with geojson endpoint', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockPrisma.routeCache.create.mockResolvedValue({});

      mockAxios.post.mockResolvedValue({
        status: 200,
        data: {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: {
              summary: { distance: 1000, duration: 300 },
              segments: [],
            },
            geometry: {
              type: 'LineString',
              coordinates: [[-73.9855, 40.7580], [-73.9857, 40.7484]],
            },
          }],
        },
      });

      await routingService.calculateRoute(fromCoords, toCoords, 'cycling-regular', ors(SERVER_KEY));

      expect(mockAxios.post).toHaveBeenCalledWith(
        'https://api.openrouteservice.org/v2/directions/cycling-regular/geojson',
        {
          coordinates: [
            [fromCoords.longitude, fromCoords.latitude],
            [toCoords.longitude, toCoords.latitude],
          ],
        },
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'test-ors-api-key',
          }),
          timeout: 10000,
        })
      );
    });

    it('RTE-009: handles API response with no features', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);

      mockAxios.post.mockResolvedValue({
        status: 200,
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      });

      // Should fall back to haversine when API returns empty features
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(SERVER_KEY));

      expect(result.source).toBe('haversine');
    });
  });

  describe('RTE-013: getApiKeyForTrip', () => {
    beforeEach(() => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockPrisma.trip.findUnique.mockResolvedValue({ userId: OWNER_ID });
    });

    /** A fresh service whose server key is `apiKey` (the key is read once at construction). */
    function serviceWithServerKey(apiKey: string | undefined): typeof routingService {
      const mockedConfig = config as { openRouteService: { apiKey: string | undefined } };
      mockedConfig.openRouteService.apiKey = apiKey;
      let svc!: typeof routingService;
      try {
        jest.isolateModules(() => {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          svc = require('../routing.service').default as typeof routingService;
        });
      } finally {
        mockedConfig.openRouteService.apiKey = SERVER_KEY;
      }
      return svc;
    }

    it("uses the trip owner's decrypted key before the server key", async () => {
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({
        userId: OWNER_ID,
        openrouteserviceApiKey: encryptSecret('owner-key'),
      });

      expect(await routingService.getApiKeyForTrip(TRIP_ID)).toBe('owner-key');
      expect(mockPrisma.trip.findUnique).toHaveBeenCalledWith({
        where: { id: TRIP_ID },
        select: { userId: true },
      });
      expect(mockPrisma.userIntegrations.findUnique).toHaveBeenCalledWith({ where: { userId: OWNER_ID } });
    });

    it.each([null, '   '])('falls back to the server key when the owner has none (%p)', async (stored) => {
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({ openrouteserviceApiKey: stored });
      expect(await routingService.getApiKeyForTrip(TRIP_ID)).toBe(SERVER_KEY);
    });

    it('works with only an owner key and no server key', async () => {
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({
        openrouteserviceApiKey: encryptSecret('owner-key'),
      });
      expect(await serviceWithServerKey(undefined).getApiKeyForTrip(TRIP_ID)).toBe('owner-key');
    });

    it.each([undefined, '', '  '])('is null when neither has a key (server key %p)', async (serverKey) => {
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({ openrouteserviceApiKey: null });
      expect(await serviceWithServerKey(serverKey).getApiKeyForTrip(TRIP_ID)).toBeNull();
    });

    it('falls back to the server key when the stored key cannot be decrypted', async () => {
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({ openrouteserviceApiKey: 'enc:v1:broken' });
      expect(await routingService.getApiKeyForTrip(TRIP_ID)).toBe(SERVER_KEY);
    });
  });

  describe('API key use', () => {
    const orsResponse = {
      status: 200,
      data: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { summary: { distance: 1200, duration: 480 }, segments: [] },
          geometry: { type: 'LineString', coordinates: [[-73.9855, 40.7580], [-73.9857, 40.7484]] },
        }],
      },
    };

    it('RTE-014: sends the key it was given', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockAxios.post.mockResolvedValue(orsResponse);

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors('owner-key'));

      expect(mockAxios.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Object),
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'owner-key' }) })
      );
    });

    it('RTE-014: without a key it estimates, calls nothing and caches nothing', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', NO_ROUTING);

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).not.toHaveBeenCalled();
      expect(mockPrisma.routeCache.upsert).not.toHaveBeenCalled();
    });

    it('RTE-015: a cached route is served whatever the key', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue({
        id: 1, fromLat: 40.7580, fromLon: -73.9855, toLat: 40.7484, toLon: -73.9857,
        distance: 1.5, duration: 10, profile: 'driving-car', routeGeometry: null,
        createdAt: new Date(), updatedAt: new Date(),
      });

      for (const key of ['owner-key', SERVER_KEY, null]) {
        const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(key));
        expect(result).toMatchObject({ source: 'route', distance: 1.5 });
      }
      expect(mockAxios.post).not.toHaveBeenCalled();
    });

    it('RTE-015: refreshing an expired cache entry restarts its age', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockAxios.post.mockResolvedValue(orsResponse);

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ors(SERVER_KEY));

      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ createdAt: expect.any(Date) }) })
      );
    });
  });

  describe('RTE-016: getRoutingContextForTrip', () => {
    beforeEach(() => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockPrisma.trip.findUnique.mockResolvedValue({ userId: OWNER_ID });
    });

    it("uses the owner's Google key when the owner chose Google, and reads only the owner", async () => {
      mockPrisma.userPreferences.findUnique.mockResolvedValue({ routingProvider: 'google' });
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({
        openrouteserviceApiKey: encryptSecret('owner-ors'),
        googleMapsApiKey: encryptSecret('owner-google'),
      });

      expect(await routingService.getRoutingContextForTrip(TRIP_ID)).toEqual({
        googleApiKey: 'owner-google',
        openRouteServiceKey: 'owner-ors',
      });
      expect(mockPrisma.userPreferences.findUnique).toHaveBeenCalledWith({ where: { userId: OWNER_ID } });
      expect(mockPrisma.userIntegrations.findUnique).toHaveBeenCalledWith({ where: { userId: OWNER_ID } });
    });

    it('ignores a saved Google key when the owner did not choose Google routing', async () => {
      mockPrisma.userPreferences.findUnique.mockResolvedValue({ routingProvider: 'openrouteservice' });
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({
        openrouteserviceApiKey: null,
        googleMapsApiKey: encryptSecret('owner-google'),
      });
      expect(await routingService.getRoutingContextForTrip(TRIP_ID)).toEqual({
        googleApiKey: null,
        openRouteServiceKey: SERVER_KEY,
      });
    });

    it('keeps the ORS key when the Google key cannot be decrypted', async () => {
      mockPrisma.userPreferences.findUnique.mockResolvedValue({ routingProvider: 'google' });
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({
        openrouteserviceApiKey: encryptSecret('owner-ors'),
        googleMapsApiKey: 'enc:v1:broken',
      });
      expect(await routingService.getRoutingContextForTrip(TRIP_ID)).toEqual({
        googleApiKey: null,
        openRouteServiceKey: 'owner-ors',
      });
    });

    it('falls back to the server key when the settings cannot be read', async () => {
      mockPrisma.userPreferences.findUnique.mockRejectedValue(new Error('db down'));
      mockPrisma.userIntegrations.findUnique.mockResolvedValue({});
      expect(await routingService.getRoutingContextForTrip(TRIP_ID)).toEqual({
        googleApiKey: null,
        openRouteServiceKey: SERVER_KEY,
      });
    });

    it('isRoutingConfigured is true for Google only, ORS only, and false for neither', () => {
      expect(isRoutingConfigured({ googleApiKey: 'g', openRouteServiceKey: null })).toBe(true);
      expect(isRoutingConfigured({ googleApiKey: null, openRouteServiceKey: 'o' })).toBe(true);
      expect(isRoutingConfigured(NO_ROUTING)).toBe(false);
    });
  });

  describe('RTE-017: Google routing order and failures', () => {
    const geometryRow = {
      id: 1, fromLat: 40.758, fromLon: -73.9855, toLat: 40.7484, toLon: -73.9857,
      distance: 1.5, duration: 10, profile: 'driving-car', routeGeometry: null,
      createdAt: new Date(), updatedAt: new Date(),
    };
    const googleOk = { status: 200, data: { routes: [{ distanceMeters: 2000, duration: '300s' }] } };
    const orsOk = {
      status: 200,
      data: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { summary: { distance: 1200, duration: 480 }, segments: [] },
          geometry: { type: 'LineString', coordinates: [[-73.9855, 40.758], [-73.9857, 40.7484]] },
        }],
      },
    };
    const httpError = (status: number) =>
      Object.assign(new Error(`Request failed with status code ${status}`), {
        isAxiosError: true,
        response: { status, data: {} },
      });
    let keyCounter = 0;
    /** A key no earlier test used, so the in-memory failure state cannot leak between tests. */
    const freshGoogle = (): RoutingContext => ({
      googleApiKey: `google-key-${keyCounter++}`,
      openRouteServiceKey: SERVER_KEY,
    });
    const cacheRows = (rows: Partial<Record<'google' | 'openrouteservice', typeof geometryRow>>) =>
      mockPrisma.routeCache.findFirst.mockImplementation((async (args: { where: { provider: 'google' | 'openrouteservice' } }) =>
        rows[args.where.provider] ?? null) as never);

    beforeEach(() => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockPrisma.routeCache.findFirst.mockReset();
      mockPrisma.routeCache.upsert.mockResolvedValue({});
      mockAxios.post.mockReset();
    });

    it('serves the Google cache without any call', async () => {
      cacheRows({ google: geometryRow });
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', freshGoogle());
      expect(result).toMatchObject({ source: 'route', distance: 1.5 });
      expect(mockAxios.post).not.toHaveBeenCalled();
    });

    it("calls Google with the context's key and caches it as google", async () => {
      cacheRows({});
      mockAxios.post.mockResolvedValue(googleOk);
      const context = freshGoogle();
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      expect(result).toMatchObject({ source: 'route', distance: 2 });
      expect(mockAxios.post.mock.calls[0][2]).toMatchObject({ headers: { 'X-Goog-Api-Key': context.googleApiKey } });
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ provider: 'google' }) })
      );
    });

    it('works with a Google key and no ORS key', async () => {
      cacheRows({});
      mockAxios.post.mockResolvedValue(googleOk);
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', {
        googleApiKey: 'google-only-key',
        openRouteServiceKey: null,
      });
      expect(result.source).toBe('route');
    });

    it('after a Google failure, uses the OpenRouteService cache before calling OpenRouteService', async () => {
      cacheRows({ openrouteservice: geometryRow });
      mockAxios.post.mockRejectedValue(httpError(500));
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', freshGoogle());
      expect(result).toMatchObject({ source: 'route', distance: 1.5 });
      expect(mockAxios.post).toHaveBeenCalledTimes(1); // Google only
    });

    it('after a Google failure with no cache, calls OpenRouteService live', async () => {
      cacheRows({});
      mockAxios.post.mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(orsOk);
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', freshGoogle());
      expect(result).toMatchObject({ source: 'route', distance: 1.2 });
      expect(String(mockAxios.post.mock.calls[1][0])).toContain('openrouteservice');
    });

    it('falls to the estimate when Google fails and there is no ORS key', async () => {
      cacheRows({});
      mockAxios.post.mockRejectedValue(httpError(500));
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', {
        googleApiKey: 'google-fails-key',
        openRouteServiceKey: null,
      });
      expect(result.source).toBe('haversine');
    });

    it('remembers a key-wide Google failure so the next pair does not call Google again', async () => {
      cacheRows({});
      const context = freshGoogle();
      mockAxios.post.mockImplementation((async (url: string) => {
        if (url.includes('googleapis')) throw httpError(403);
        return orsOk;
      }) as never);

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      await routingService.calculateRoute(newYork, losAngeles, 'driving-car', context);
      await routingService.calculateRoute(fromCoords, newYork, 'driving-car', context);

      const googleCalls = mockAxios.post.mock.calls.filter((call) => String(call[0]).includes('googleapis'));
      expect(googleCalls).toHaveLength(1);
    });

    it('tries Google again once the pause is over', async () => {
      cacheRows({});
      const context = freshGoogle();
      mockAxios.post.mockImplementation((async (url: string) => {
        if (url.includes('googleapis')) throw httpError(429);
        return orsOk;
      }) as never);
      const now = jest.spyOn(Date, 'now');
      const start = Date.now();
      now.mockReturnValue(start);
      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      now.mockReturnValue(start + 6 * 60 * 1000);
      await routingService.calculateRoute(newYork, losAngeles, 'driving-car', context);
      now.mockRestore();

      const googleCalls = mockAxios.post.mock.calls.filter((call) => String(call[0]).includes('googleapis'));
      expect(googleCalls).toHaveLength(2);
    });

    it('does not pause Google for other pairs when one pair has no route', async () => {
      cacheRows({});
      const context = freshGoogle();
      mockAxios.post
        .mockResolvedValueOnce({ status: 200, data: { routes: [] } }) // no route for pair one
        .mockResolvedValueOnce(orsOk) // ORS answers pair one
        .mockResolvedValueOnce(googleOk); // Google still tried for pair two

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      const second = await routingService.calculateRoute(newYork, losAngeles, 'driving-car', context);

      expect(String(mockAxios.post.mock.calls[2][0])).toContain('googleapis');
      expect(second.distance).toBe(2);
    });

    it('does not pause Google for a per-pair 400', async () => {
      cacheRows({});
      const context = freshGoogle();
      mockAxios.post
        .mockRejectedValueOnce(httpError(400))
        .mockResolvedValueOnce(orsOk)
        .mockResolvedValueOnce(googleOk);
      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      await routingService.calculateRoute(newYork, losAngeles, 'driving-car', context);
      expect(String(mockAxios.post.mock.calls[2][0])).toContain('googleapis');
    });

    it.each([
      ['API_KEY_INVALID detail', { error: { status: 'INVALID_ARGUMENT', message: 'bad', details: [{ reason: 'API_KEY_INVALID' }] } }],
      ['API_KEY_EXPIRED detail', { error: { status: 'INVALID_ARGUMENT', message: 'bad', details: [{ reason: 'API_KEY_EXPIRED' }] } }],
      ['message only', { error: { message: 'API key not valid. Please pass a valid API key.' } }],
    ])('treats a 400 with %s as key-wide and pauses Google', async (_name, body) => {
      cacheRows({});
      const context = freshGoogle();
      mockAxios.post.mockImplementation((async (url: string) => {
        if (url.includes('googleapis')) {
          throw Object.assign(new Error('Request failed with status code 400'), {
            isAxiosError: true,
            response: { status: 400, data: body },
          });
        }
        return orsOk;
      }) as never);

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      await routingService.calculateRoute(newYork, losAngeles, 'driving-car', context);

      const googleCalls = mockAxios.post.mock.calls.filter((call) => String(call[0]).includes('googleapis'));
      expect(googleCalls).toHaveLength(1);
    });

    it('keeps another 400 per-pair even with a JSON body', async () => {
      cacheRows({});
      const context = freshGoogle();
      let googleCalls = 0;
      mockAxios.post.mockImplementation((async (url: string) => {
        if (url.includes('googleapis')) {
          googleCalls++;
          throw Object.assign(new Error('Request failed with status code 400'), {
            isAxiosError: true,
            response: { status: 400, data: { error: { status: 'INVALID_ARGUMENT', message: 'Invalid location', details: [{ reason: 'OTHER' }] } } },
          });
        }
        return orsOk;
      }) as never);
      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      await routingService.calculateRoute(newYork, losAngeles, 'driving-car', context);
      expect(googleCalls).toBe(2);
    });

    it('never logs the key', async () => {
      cacheRows({});
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockAxios.post.mockRejectedValue(httpError(403));
      const context = freshGoogle();
      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', context);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(context.googleApiKey as string);
    });
  });

  describe('RTE-018: retrying with the server key', () => {
    const ownerKey: RoutingContext = { googleApiKey: null, openRouteServiceKey: 'owner-key' };
    const orsOk = {
      status: 200,
      data: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { summary: { distance: 1200, duration: 480 }, segments: [] },
          geometry: { type: 'LineString', coordinates: [[-73.9855, 40.7580], [-73.9857, 40.7484]] },
        }],
      },
    };

    function httpError(status: number): Error & { isAxiosError: boolean; response: { status: number } } {
      return Object.assign(new Error(`Request failed with status code ${status}`), {
        isAxiosError: true,
        response: { status },
      });
    }

    function authorizationsSent(): string[] {
      return mockAxios.post.mock.calls.map((call) => (call[2] as { headers: { Authorization: string } }).headers.Authorization);
    }

    beforeEach(() => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
    });

    /** A fresh service whose server key is `apiKey` (the key is read once at construction). */
    function serviceWithServerKey(apiKey: string | undefined): typeof routingService {
      const mockedConfig = config as { openRouteService: { apiKey: string | undefined } };
      mockedConfig.openRouteService.apiKey = apiKey;
      let svc!: typeof routingService;
      try {
        jest.isolateModules(() => {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          svc = require('../routing.service').default as typeof routingService;
        });
      } finally {
        mockedConfig.openRouteService.apiKey = SERVER_KEY;
      }
      return svc;
    }

    it.each([401, 403, 429])('retries once with the server key when the owner key gets a %i', async (status) => {
      mockAxios.post.mockRejectedValueOnce(httpError(status)).mockResolvedValueOnce(orsOk);

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ownerKey);

      expect(result.source).toBe('route');
      expect(authorizationsSent()).toEqual(['owner-key', SERVER_KEY]);
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledTimes(1);
      const warnings = (console.warn as jest.Mock).mock.calls.flat().join(' ');
      expect(warnings).not.toContain('owner-key');
      expect(warnings).not.toContain(SERVER_KEY);
    });

    it('does not retry a 500', async () => {
      mockAxios.post.mockRejectedValue(httpError(500));

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ownerKey);

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('does not retry when there is no server key', async () => {
      mockAxios.post.mockRejectedValue(httpError(401));

      const result = await serviceWithServerKey(undefined).calculateRoute(fromCoords, toCoords, 'driving-car', ownerKey);

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('does not retry when the key used is the server key', async () => {
      mockAxios.post.mockRejectedValue(httpError(429));

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', {
        googleApiKey: null,
        openRouteServiceKey: SERVER_KEY,
      });

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('falls back to haversine when both keys are refused, after a single retry', async () => {
      mockAxios.post.mockRejectedValue(httpError(401));

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ownerKey);

      expect(result.source).toBe('haversine');
      expect(authorizationsSent()).toEqual(['owner-key', SERVER_KEY]);
      expect(mockPrisma.routeCache.upsert).not.toHaveBeenCalled();
    });

    it('still retries with the server key after Google has failed', async () => {
      mockAxios.post
        .mockRejectedValueOnce(httpError(500)) // Google
        .mockRejectedValueOnce(httpError(401)) // the owner's OpenRouteService key
        .mockResolvedValueOnce(orsOk);

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', {
        googleApiKey: 'google-then-ors-key',
        openRouteServiceKey: 'owner-key',
      });

      expect(result.source).toBe('route');
      expect(authorizationsSent().slice(1)).toEqual(['owner-key', SERVER_KEY]);
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledTimes(1);
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ provider: 'openrouteservice' }) })
      );
    });

    it('makes no call at all without a key, even with a server key set', async () => {
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', NO_ROUTING);

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).not.toHaveBeenCalled();
    });
  });

  describe('cleanupCache', () => {
    it('RTE-010: removes old cache entries', async () => {
      mockPrisma.routeCache.deleteMany.mockResolvedValue({ count: 5 });

      const deletedCount = await routingService.cleanupCache();

      expect(deletedCount).toBe(5);
      expect(mockPrisma.routeCache.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            createdAt: expect.objectContaining({
              lt: expect.any(Date),
            }),
          }),
        })
      );
    });

    it('RTE-011: returns 0 when cleanup fails', async () => {
      mockPrisma.routeCache.deleteMany.mockRejectedValue(new Error('DB error'));

      const deletedCount = await routingService.cleanupCache();

      expect(deletedCount).toBe(0);
    });
  });
});
