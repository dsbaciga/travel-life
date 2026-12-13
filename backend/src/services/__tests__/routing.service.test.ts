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
 * - RTE-016: A refused key (401/403/429) is retried once with the server key before the Haversine fallback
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
import routingService from '../routing.service';
import config from '../../config';
import { encryptSecret } from '../../security/encryption';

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

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', SERVER_KEY);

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

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', SERVER_KEY);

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

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', SERVER_KEY);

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

      const result = await routingService.calculateRoute(newYork, losAngeles, 'driving-car', SERVER_KEY);

      // NYC to LA is approximately 3944 km straight line
      expect(result.source).toBe('haversine');
      expect(result.distance).toBeGreaterThan(3500);
      expect(result.distance).toBeLessThan(4500);
    });

    it('RTE-005: estimates duration based on profile', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockAxios.post.mockRejectedValue(new Error('unavailable'));

      const carResult = await routingService.calculateRoute(
        newYork, losAngeles, 'driving-car', SERVER_KEY
      );
      const walkResult = await routingService.calculateRoute(
        newYork, losAngeles, 'foot-walking', SERVER_KEY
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

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', SERVER_KEY);

      // Cache writes go through upsert (not create) so concurrent identical
      // route requests cannot trip the unique constraint.
      expect(mockPrisma.routeCache.create).not.toHaveBeenCalled();
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            route_cache_coords_profile_unique: {
              fromLat: fromCoords.latitude,
              fromLon: fromCoords.longitude,
              toLat: toCoords.latitude,
              toLon: toCoords.longitude,
              profile: 'driving-car',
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
      const result = await routingService.calculateRoute(fromCoords, fromCoords, 'driving-car', SERVER_KEY);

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

      await routingService.calculateRoute(fromCoords, toCoords, 'cycling-regular', SERVER_KEY);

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
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', SERVER_KEY);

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

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', 'owner-key');

      expect(mockAxios.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Object),
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'owner-key' }) })
      );
    });

    it('RTE-014: without a key it estimates, calls nothing and caches nothing', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', null);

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
        const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', key);
        expect(result).toMatchObject({ source: 'route', distance: 1.5 });
      }
      expect(mockAxios.post).not.toHaveBeenCalled();
    });

    it('RTE-015: refreshing an expired cache entry restarts its age', async () => {
      mockPrisma.routeCache.findFirst.mockResolvedValue(null);
      mockAxios.post.mockResolvedValue(orsResponse);

      await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', SERVER_KEY);

      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ createdAt: expect.any(Date) }) })
      );
    });
  });

  describe('RTE-016: retrying with the server key', () => {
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

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', 'owner-key');

      expect(result.source).toBe('route');
      expect(authorizationsSent()).toEqual(['owner-key', SERVER_KEY]);
      expect(mockPrisma.routeCache.upsert).toHaveBeenCalledTimes(1);
      const warnings = (console.warn as jest.Mock).mock.calls.flat().join(' ');
      expect(warnings).not.toContain('owner-key');
      expect(warnings).not.toContain(SERVER_KEY);
    });

    it('does not retry a 500', async () => {
      mockAxios.post.mockRejectedValue(httpError(500));

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', 'owner-key');

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('does not retry when there is no server key', async () => {
      mockAxios.post.mockRejectedValue(httpError(401));

      const result = await serviceWithServerKey(undefined).calculateRoute(fromCoords, toCoords, 'driving-car', 'owner-key');

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('does not retry when the key used is the server key', async () => {
      mockAxios.post.mockRejectedValue(httpError(429));

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', ` ${SERVER_KEY}`.trim());

      expect(result.source).toBe('haversine');
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('falls back to haversine when both keys are refused, after a single retry', async () => {
      mockAxios.post.mockRejectedValue(httpError(401));

      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', 'owner-key');

      expect(result.source).toBe('haversine');
      expect(authorizationsSent()).toEqual(['owner-key', SERVER_KEY]);
      expect(mockPrisma.routeCache.upsert).not.toHaveBeenCalled();
    });

    it('makes no call at all without a key, even with a server key set', async () => {
      const result = await routingService.calculateRoute(fromCoords, toCoords, 'driving-car', null);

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
