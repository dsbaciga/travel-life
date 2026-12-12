/**
 * openingChecks.service tests: the visit verdict (closing time, opens later, runs past closing,
 * midnight chaining, holidays) and how activities are turned into checks.
 */

const mockPrisma = {
  trip: { findUnique: jest.fn() },
  activity: { findMany: jest.fn() },
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockVerifyTrip = jest.fn();
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: (...args: unknown[]) => mockVerifyTrip(...args),
}));

import openingHoursService from '../openingHours.service';
import openingChecksService, { buildOpeningChecks } from '../openingChecks.service';
import { AppError } from '../../errors/errors';

const PARIS = 'Europe/Paris';
// 2026-07-20 is a Monday; Paris is UTC+2 in July.
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+02:00`);
const MON = '2026-07-20';
const SUN = '2026-07-26';

describe('evaluateVisit', () => {
  const visit = (spec: string, start: Date, end: Date | null = null) =>
    openingHoursService.evaluateVisit(spec, start, end, PARIS);

  it('reports when an open place closes', () => {
    expect(visit('Mo-Fr 09:00-17:00', at(MON, '10:00'))).toMatchObject({ status: 'OPEN', closesAt: '17:00' });
  });

  it('flags a visit that runs past closing, and not one that ends exactly at closing', () => {
    expect(visit('Mo-Fr 09:00-17:00', at(MON, '16:00'), at(MON, '18:00')).runsPastClosing).toBe(true);
    expect(visit('Mo-Fr 09:00-17:00', at(MON, '16:00'), at(MON, '17:00')).runsPastClosing).toBe(false);
  });

  it('says a place is shut all day on that weekday', () => {
    expect(visit('Tu-Su 09:00-17:00', at(MON, '10:00'))).toMatchObject({ status: 'CLOSED', closedAllDay: true, weekday: 1 });
    expect(visit('Mo-Fr 09:00-17:00; Mo off', at(MON, '10:00'))).toMatchObject({ status: 'CLOSED', closedAllDay: true });
  });

  it('says when a place opens later the same day, and nothing when it has already shut', () => {
    expect(visit('Mo-Fr 09:00-17:00', at(MON, '07:30'))).toMatchObject({ closedAllDay: false, opensAt: '09:00' });
    expect(visit('Mo-Fr 09:00-17:00', at(MON, '19:00'))).toMatchObject({ closedAllDay: false, opensAt: null });
  });

  it('reads the closing time of a range that crosses midnight, from either side of it', () => {
    expect(visit('Fr-Sa 20:00-02:00', at('2026-07-24', '21:00'))).toMatchObject({ closesAt: '02:00' });
    expect(visit('Fr-Sa 20:00-02:00', at('2026-07-25', '01:00'))).toMatchObject({ status: 'OPEN', closesAt: '02:00' });
  });

  it('follows back-to-back days and gives no closing time for a place that never shuts', () => {
    expect(visit('24/7', at(MON, '10:00'))).toMatchObject({ status: 'OPEN', closesAt: null });
    expect(visit('Mo-Tu 00:00-24:00', at(MON, '10:00'))).toMatchObject({ closesAt: '00:00' });
    expect(visit('24/7', at(MON, '10:00'), at(MON, '23:00')).runsPastClosing).toBeUndefined();
  });

  it('is UNKNOWN for hours it cannot read, a bad zone, or a holiday-dependent answer', () => {
    expect(visit('sunrise-sunset', at(MON, '10:00')).status).toBe('UNKNOWN');
    expect(openingHoursService.evaluateVisit('Mo-Fr 09:00-17:00', at(MON, '10:00'), null, 'Nowhere/Land').status).toBe('UNKNOWN');
    expect(visit('Mo-Fr 09:00-17:00; PH off', at(MON, '10:00')).status).toBe('UNKNOWN');
  });

  it('commits through a holiday rule when both readings agree, without inventing details', () => {
    expect(visit('Mo-Fr 09:00-17:00; PH off', at(SUN, '10:00')).status).toBe('CLOSED');
  });
});

describe('buildOpeningChecks', () => {
  const activity = (over: Record<string, unknown> = {}) => ({
    id: 1,
    startTime: at(MON, '10:00'),
    endTime: null,
    allDay: false,
    timezone: null,
    location: { openingHours: 'Mo-Fr 09:00-17:00', timezone: PARIS },
    ...over,
  });

  it('returns a check per decided activity', () => {
    const checks = buildOpeningChecks([activity()], null);
    expect(checks).toEqual([expect.objectContaining({ activityId: 1, status: 'OPEN', closesAt: '17:00' })]);
  });

  it('skips unreadable hours, all-day items, missing hours and items with no zone to read them in', () => {
    const checks = buildOpeningChecks(
      [
        activity({ id: 2, location: { openingHours: 'sunrise-sunset', timezone: PARIS } }),
        activity({ id: 3, allDay: true }),
        activity({ id: 4, location: { openingHours: null, timezone: PARIS } }),
        activity({ id: 5, location: { openingHours: 'Mo-Fr 09:00-17:00', timezone: null } }),
        activity({ id: 6, startTime: null }),
      ],
      null
    );
    expect(checks).toEqual([]);
  });

  it('falls back from the place zone to the activity zone, then the trip zone', () => {
    const noPlaceZone = { openingHours: 'Mo-Fr 09:00-17:00', timezone: null };
    expect(buildOpeningChecks([activity({ location: noPlaceZone, timezone: PARIS })], null)).toHaveLength(1);
    expect(buildOpeningChecks([activity({ location: noPlaceZone })], PARIS)).toHaveLength(1);
  });
});

describe('getTripOpeningChecks', () => {
  beforeEach(() => jest.clearAllMocks());

  it('needs view access and propagates a refusal', async () => {
    mockVerifyTrip.mockRejectedValue(new AppError('nope', 404));
    await expect(openingChecksService.getTripOpeningChecks(1, 2)).rejects.toThrow('nope');
    expect(mockVerifyTrip).toHaveBeenCalledWith(1, 2, 'view');
    expect(mockPrisma.activity.findMany).not.toHaveBeenCalled();
  });

  it('returns the checks for the trip', async () => {
    mockVerifyTrip.mockResolvedValue({});
    mockPrisma.trip.findUnique.mockResolvedValue({ timezone: PARIS });
    mockPrisma.activity.findMany.mockResolvedValue([
      { id: 9, startTime: at(MON, '10:00'), endTime: null, allDay: false, timezone: null,
        location: { openingHours: 'Tu-Su 09:00-17:00', timezone: PARIS } },
    ]);
    const result = await openingChecksService.getTripOpeningChecks(1, 2);
    expect(result.checks).toEqual([expect.objectContaining({ activityId: 9, status: 'CLOSED', closedAllDay: true })]);
  });
});
