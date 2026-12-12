/**
 * Track insights service tests
 *
 * - TKI-001: every read is scoped to the caller's own points and checks trip access
 * - TKI-002: denied access reads nothing
 * - TKI-003: summary groups by the trip-zone day and omits days with no drawable line
 * - TKI-004: route rejects a malformed date
 * - TKI-005: visits with no points short-circuit to an empty, not-good result
 * - TKI-006: visits flag a planned item the covered trail never came near
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockPrisma = {
  tripTrackPoint: { findMany: jest.fn() },
  trip: { findUnique: jest.fn() },
  activity: { findMany: jest.fn() },
  lodging: { findMany: jest.fn() },
  transportation: { findMany: jest.fn() },
  location: { findMany: jest.fn() },
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockVerifyTrip = jest.fn();
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: (...args: unknown[]) => mockVerifyTrip(...args),
}));

jest.mock('../_shared/timezoneResolution', () => {
  const actual = jest.requireActual('../_shared/timezoneResolution') as Record<string, unknown>;
  return { ...actual, getUserTimezone: async () => 'UTC' };
});

import service from '../trackInsights.service';
import { AppError } from '../../errors/errors';

const USER = 7;
const TRIP = 3;
const row = (iso: string, lat: number, lng = 10) => ({
  latitude: lat,
  longitude: lng,
  accuracy: 10,
  recordedAt: new Date(iso),
});

describe('TrackInsightsService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyTrip.mockResolvedValue({} as never);
    mockPrisma.trip.findUnique.mockResolvedValue({ timezone: 'Europe/Paris' } as never);
    mockPrisma.activity.findMany.mockResolvedValue([] as never);
    mockPrisma.lodging.findMany.mockResolvedValue([] as never);
    mockPrisma.transportation.findMany.mockResolvedValue([] as never);
    mockPrisma.location.findMany.mockResolvedValue([] as never);
  });

  it('TKI-001 reads only the caller own points', async () => {
    mockPrisma.tripTrackPoint.findMany.mockResolvedValue([] as never);
    await service.getTrackSummary(USER, TRIP);
    await service.getRoute(USER, TRIP, '2027-03-14');
    await service.getRoute(USER, TRIP);
    await service.getVisits(USER, TRIP, '2027-03-14');
    for (const [arg] of mockPrisma.tripTrackPoint.findMany.mock.calls as Array<[{ where: { userId: number; tripId: number } }]>) {
      expect(arg.where.userId).toBe(USER);
      expect(arg.where.tripId).toBe(TRIP);
    }
    expect(mockVerifyTrip).toHaveBeenCalledTimes(4);
  });

  it('TKI-002 denied access reads nothing', async () => {
    mockVerifyTrip.mockRejectedValue(new AppError('Trip not found', 404) as never);
    await expect(service.getVisits(USER, TRIP, '2027-03-14')).rejects.toThrow('Trip not found');
    expect(mockPrisma.tripTrackPoint.findMany).not.toHaveBeenCalled();
  });

  it('TKI-003 summary buckets by trip-zone day and omits a day with one stray fix', async () => {
    mockPrisma.tripTrackPoint.findMany.mockResolvedValue([
      // 23:30 UTC on the 13th is 00:30 on the 14th in Paris (winter time, UTC+1).
      row('2027-01-13T23:30:00Z', 48.85),
      row('2027-01-13T23:40:00Z', 48.86),
      row('2027-01-14T10:00:00Z', 48.87),
      row('2027-01-15T10:00:00Z', 48.9),
    ] as never);
    const r = await service.getTrackSummary(USER, TRIP);
    expect(r.timezone).toBe('Europe/Paris');
    expect(r.days.map((d) => d.date)).toEqual(['2027-01-14']);
    expect(r.days[0].pointCount).toBe(3);
  });

  it('TKI-004 rejects a malformed date', async () => {
    await expect(service.getRoute(USER, TRIP, '14-03-2027')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('TKI-005 no points: nothing to say', async () => {
    mockPrisma.tripTrackPoint.findMany.mockResolvedValue([] as never);
    const r = await service.getVisits(USER, TRIP, '2027-01-14');
    expect(r.coverage.good).toBe(false);
    expect(r.skipped).toEqual([]);
    expect(r.stops).toEqual([]);
    expect(mockPrisma.activity.findMany).not.toHaveBeenCalled();
  });

  it('TKI-006 flags an activity the covered trail never came near', async () => {
    const start = Date.parse('2027-01-14T07:00:00Z'); // 08:00 Paris
    const points = [];
    for (let i = 0; i <= 72; i++) {
      points.push(row(new Date(start + i * 600_000).toISOString(), 48 + i * 0.0009));
    }
    mockPrisma.tripTrackPoint.findMany.mockResolvedValue(points as never);
    mockPrisma.activity.findMany.mockResolvedValue([
      {
        id: 11,
        name: 'Louvre',
        allDay: true,
        startTime: new Date('2027-01-14T09:00:00Z'),
        endTime: null,
        timezone: null,
        location: { latitude: 48.5, longitude: 10.5 },
      },
      {
        id: 12,
        name: 'Other day',
        allDay: true,
        startTime: new Date('2027-01-15T09:00:00Z'),
        endTime: null,
        timezone: null,
        location: { latitude: 48.6, longitude: 10.6 },
      },
    ] as never);
    const r = await service.getVisits(USER, TRIP, '2027-01-14');
    expect(r.coverage.good).toBe(true);
    expect(r.skipped).toEqual([{ id: 11, name: 'Louvre' }]);
  });
});
