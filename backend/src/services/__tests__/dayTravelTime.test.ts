/**
 * Day Travel Time Tests (travel between a day's items)
 *
 * Test cases:
 * - DTT-001: Short hops are walked (foot-walking) and long ones driven, with ORS durations and source 'route'
 * - DTT-002: Without an API key every pair is a straight-line estimate and ORS is never called
 * - DTT-003: One failing pair falls back alone; the batch still succeeds
 * - DTT-004: The same place needs no routing; a flight-length hop has no duration
 * - DTT-005: Needs only view access; a denied permission propagates and nothing is routed
 * - DTT-006: The body schema caps the batch and validates coordinates
 * - DTT-007: Estimates use the health check's speeds and the tight threshold is shared
 * - DTT-008: Routing calls are capped across concurrent requests
 * - DTT-009: The trip owner's own key is used, also when the server has none
 * - DTT-010: A Google-only owner routes with the owner's Google key, never the viewer's; ORS-only and neither still behave
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { AppError } from '../../errors/errors';

jest.mock('@prisma/client', () => ({ Prisma: { Decimal: class {}, JsonNull: null } }));

const mockPrisma = {
  routeCache: { findFirst: jest.fn(), upsert: jest.fn() },
  trip: { findUnique: jest.fn() },
  userIntegrations: { findUnique: jest.fn() },
  userPreferences: { findUnique: jest.fn() },
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockVerifyTrip = jest.fn();
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: (...args: unknown[]) => mockVerifyTrip(...args),
}));

jest.mock('axios');
import axios from 'axios';
const mockAxios = axios as jest.Mocked<typeof axios>;

import { travelTimesBodySchema, MAX_TRAVEL_TIME_PAIRS } from '../../types/dayTravelTime.types';
import { TIGHT_BUFFER_MINUTES } from '../travelTime.service';

type Pt = { latitude: number; longitude: number };
type Svc = {
  getTravelTimes: (
    userId: number,
    tripId: number,
    body: { pairs: Array<{ from: Pt; to: Pt }> }
  ) => Promise<{
    results: Array<{ mode: string; distanceKm: number; durationMinutes: number | null; source: string }>;
  }>;
};

function loadService(apiKey: string | undefined): Svc {
  let svc!: Svc;
  jest.isolateModules(() => {
    jest.doMock('../../config', () => ({
      __esModule: true,
      default: { openRouteService: { apiKey, url: 'https://ors.test' } },
    }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    svc = require('../dayTravelTime.service').default as Svc;
  });
  return svc;
}

const ORIGIN: Pt = { latitude: 48.8566, longitude: 2.3522 };
const NEAR: Pt = { latitude: 48.8606, longitude: 2.3376 }; // about 1.2 km
const FAR: Pt = { latitude: 48.8738, longitude: 2.295 }; // about 4.5 km
const TOKYO: Pt = { latitude: 35.6762, longitude: 139.6503 };

const orsResponse = (meters: number, seconds: number) => ({
  status: 200,
  data: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { summary: { distance: meters, duration: seconds }, segments: [] },
        geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] },
      },
    ],
  },
});

describe('DayTravelTimeService.getTravelTimes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockVerifyTrip.mockResolvedValue(undefined);
    mockPrisma.routeCache.findFirst.mockResolvedValue(null);
    mockPrisma.routeCache.upsert.mockResolvedValue({});
    mockPrisma.trip.findUnique.mockResolvedValue({ userId: 1 });
    mockPrisma.userIntegrations.findUnique.mockResolvedValue({ openrouteserviceApiKey: null });
    mockPrisma.userPreferences.findUnique.mockResolvedValue({ routingProvider: 'openrouteservice' });
  });

  it('DTT-001: walks short hops and drives long ones, using routed durations', async () => {
    mockAxios.post
      .mockResolvedValueOnce(orsResponse(1500, 1080)) // walk
      .mockResolvedValueOnce(orsResponse(6000, 900)); // drive

    const { results } = await loadService('key').getTravelTimes(5, 10, {
      pairs: [
        { from: ORIGIN, to: NEAR },
        { from: ORIGIN, to: FAR },
      ],
    });

    expect(mockVerifyTrip).toHaveBeenCalledWith(5, 10, 'view');
    expect(results[0]).toMatchObject({ mode: 'walk', durationMinutes: 18, source: 'route' });
    expect(results[1]).toMatchObject({ mode: 'drive', durationMinutes: 15, source: 'route' });
    const urls = mockAxios.post.mock.calls.map((c) => c[0]);
    expect(urls).toContain('https://ors.test/v2/directions/foot-walking/geojson');
    expect(urls).toContain('https://ors.test/v2/directions/driving-car/geojson');
  });

  it('DTT-002: without an API key every pair is an estimate and ORS is never called', async () => {
    const { results } = await loadService(undefined).getTravelTimes(5, 10, {
      pairs: [{ from: ORIGIN, to: FAR }],
    });
    expect(mockAxios.post).not.toHaveBeenCalled();
    expect(results[0].source).toBe('estimate');
    expect(results[0].mode).toBe('drive');
    expect(results[0].durationMinutes).toBeGreaterThan(0);
  });

  it("DTT-009: routes with the trip owner's key, not the viewer's, when the server has none", async () => {
    mockPrisma.userIntegrations.findUnique.mockResolvedValue({ openrouteserviceApiKey: 'owner-key' });
    mockAxios.post.mockResolvedValue(orsResponse(6000, 900));

    const { results } = await loadService(undefined).getTravelTimes(5, 10, {
      pairs: [{ from: ORIGIN, to: FAR }],
    });

    expect(results[0].source).toBe('route');
    expect(mockPrisma.userIntegrations.findUnique).toHaveBeenCalledWith({ where: { userId: 1 } });
    expect(mockAxios.post.mock.calls[0][2]).toMatchObject({ headers: { Authorization: 'owner-key' } });
  });

  it("DTT-010: a Google-only owner routes with the owner's Google key, never the viewer's", async () => {
    mockPrisma.userIntegrations.findUnique.mockResolvedValue({
      openrouteserviceApiKey: null,
      googleMapsApiKey: 'owner-google-key',
    });
    mockPrisma.userPreferences.findUnique.mockResolvedValue({ routingProvider: 'google' });
    mockAxios.post.mockResolvedValue({
      status: 200,
      data: { routes: [{ distanceMeters: 6000, duration: '900s' }] },
    });

    const { results } = await loadService(undefined).getTravelTimes(5, 10, {
      pairs: [{ from: ORIGIN, to: FAR }],
    });

    expect(results[0]).toMatchObject({ source: 'route', durationMinutes: 15 });
    expect(mockAxios.post.mock.calls[0][2]).toMatchObject({ headers: { 'X-Goog-Api-Key': 'owner-google-key' } });
    for (const call of [...mockPrisma.userIntegrations.findUnique.mock.calls, ...mockPrisma.userPreferences.findUnique.mock.calls]) {
      expect(call[0]).toEqual({ where: { userId: 1 } }); // the trip owner, never viewer 5
    }
  });

  it('DTT-010: with neither a Google nor an ORS key nothing is routed', async () => {
    mockPrisma.userPreferences.findUnique.mockResolvedValue({ routingProvider: 'google' });
    mockPrisma.userIntegrations.findUnique.mockResolvedValue({ openrouteserviceApiKey: null, googleMapsApiKey: null });

    const { results } = await loadService(undefined).getTravelTimes(5, 10, { pairs: [{ from: ORIGIN, to: FAR }] });

    expect(results[0].source).toBe('estimate');
    expect(mockAxios.post).not.toHaveBeenCalled();
  });

  it('DTT-003: one failing pair falls back on its own', async () => {
    mockAxios.post
      .mockRejectedValueOnce(new Error('rate limited'))
      .mockResolvedValueOnce(orsResponse(6000, 900));
    const { results } = await loadService('key').getTravelTimes(5, 10, {
      pairs: [
        { from: ORIGIN, to: NEAR },
        { from: ORIGIN, to: FAR },
      ],
    });
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.source).sort()).toEqual(['estimate', 'route']);
  });

  it('DTT-004: the same place is not routed and a flight-length hop has no duration', async () => {
    const { results } = await loadService('key').getTravelTimes(5, 10, {
      pairs: [
        { from: ORIGIN, to: ORIGIN },
        { from: ORIGIN, to: TOKYO },
      ],
    });
    expect(mockAxios.post).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({ durationMinutes: 0 });
    expect(results[1].durationMinutes).toBeNull();
  });

  it('DTT-008: routing calls are capped across concurrent requests', async () => {
    let active = 0;
    let peak = 0;
    mockAxios.post.mockImplementation(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return orsResponse(6000, 900);
    });
    const svc = loadService('key');
    const pairs = Array.from({ length: 6 }, (_, i) => ({
      from: ORIGIN,
      to: { latitude: 48.8738 + i * 0.001, longitude: 2.295 },
    }));
    const results = await Promise.all([1, 2, 3, 4].map(() => svc.getTravelTimes(5, 10, { pairs })));
    expect(results.every((r) => r.results.every((x) => x.source === 'route'))).toBe(true);
    expect(mockAxios.post.mock.calls.length).toBeGreaterThan(4);
    expect(peak).toBeLessThanOrEqual(4);
  });

  it('DTT-005: a denied permission propagates and nothing is routed', async () => {
    mockVerifyTrip.mockRejectedValue(new AppError('No access', 403));
    await expect(
      loadService('key').getTravelTimes(5, 10, { pairs: [{ from: ORIGIN, to: FAR }] })
    ).rejects.toThrow('No access');
    expect(mockAxios.post).not.toHaveBeenCalled();
  });

  it('DTT-006: the schema caps the batch and validates coordinates', () => {
    const pair = { from: ORIGIN, to: FAR };
    expect(travelTimesBodySchema.safeParse({ pairs: [pair] }).success).toBe(true);
    expect(travelTimesBodySchema.safeParse({ pairs: [] }).success).toBe(false);
    expect(
      travelTimesBodySchema.safeParse({ pairs: Array(MAX_TRAVEL_TIME_PAIRS + 1).fill(pair) }).success
    ).toBe(false);
    expect(
      travelTimesBodySchema.safeParse({ pairs: [{ from: { latitude: 91, longitude: 0 }, to: FAR }] }).success
    ).toBe(false);
  });

  it('DTT-007: estimates match the health check speeds, and the tight threshold is shared', async () => {
    const { results } = await loadService(undefined).getTravelTimes(5, 10, {
      pairs: [{ from: ORIGIN, to: FAR }],
    });
    // 50 km/h with a 20 percent buffer, as travelTime.service estimates it.
    const expected = Math.ceil((results[0].distanceKm / 50) * 60 * 1.2);
    expect(results[0].durationMinutes).toBe(expected);
    expect(TIGHT_BUFFER_MINUTES).toBe(30);
  });
});
