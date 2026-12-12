import { fromZonedTime } from 'date-fns-tz';
import prisma from '../config/database';
import { AppError } from '../errors/errors';
import { verifyTripAccessWithPermission } from './_shared/tripAccess';
import { resolveTimezone, getUserTimezone } from './_shared/timezoneResolution';
import { dayKeyInTimezone } from './_shared/dayDraft';
import { buildRoute, type RouteResult } from './_shared/trackRoute';
import { detectVisits, type DayWindow, type PlannedItemInput, type VisitDetection } from './_shared/trackVisits';
import type { LatLng } from './_shared/vendored/geo';

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Hours of the local day judged for coverage, and the hours that can hold a stop. */
const COVERAGE_HOURS: [number, number] = [8, 20];
const AWAKE_HOURS: [number, number] = [6, 22];

/** Whole-trip lines are drawn smaller, so they are simplified harder. */
const TRIP_EPSILON_M = 40;
const TRIP_MAX_POINTS = 3000;

const pad = (n: number): string => String(n).padStart(2, '0');

const toNumber = (value: unknown): number => Number(value);

const hasCoords = <T extends { latitude: unknown; longitude: unknown }>(
  row: T
): row is T & { latitude: NonNullable<T['latitude']>; longitude: NonNullable<T['longitude']> } =>
  row.latitude != null && row.longitude != null;

/**
 * What the caller's own GPS trail says about a trip, for the web app.
 *
 * Every method reads only `userId = caller`: one member's location trail is
 * never exposed to other collaborators, and nothing here is reachable from a
 * public share link (shares have their own routes and never call this).
 */
class TrackInsightsService {
  private async loadTripZone(userId: number, tripId: number, requested?: string): Promise<string> {
    const trip = await prisma.trip.findUnique({ where: { id: tripId }, select: { timezone: true } });
    return resolveTimezone(requested, trip?.timezone, await getUserTimezone(userId));
  }

  /** Instant of `date` at the given local hour in `tz`; `hour` 24 is the next midnight. */
  private localInstant(date: string, hour: number, tz: string): Date {
    const [y, m, d] = date.split('-').map(Number);
    const base = new Date(Date.UTC(y, m - 1, d + Math.floor(hour / 24)));
    const key = base.toISOString().slice(0, 10);
    return fromZonedTime(`${key}T${pad(hour % 24)}:00:00`, tz);
  }

  private dayWindow(date: string, tz: string): DayWindow {
    if (!DAY_KEY_PATTERN.test(date)) throw new AppError('Use a date like 2027-03-14.', 400);
    try {
      const w: DayWindow = {
        dayStartMs: this.localInstant(date, 0, tz).getTime(),
        dayEndMs: this.localInstant(date, 24, tz).getTime(),
        awakeStartMs: this.localInstant(date, AWAKE_HOURS[0], tz).getTime(),
        awakeEndMs: this.localInstant(date, AWAKE_HOURS[1], tz).getTime(),
        coverageStartMs: this.localInstant(date, COVERAGE_HOURS[0], tz).getTime(),
        coverageEndMs: this.localInstant(date, COVERAGE_HOURS[1], tz).getTime(),
      };
      if (Object.values(w).some((v) => Number.isNaN(v))) throw new Error('bad window');
      return w;
    } catch {
      throw new AppError("That time zone isn't recognized. Pick one from the list.", 400);
    }
  }

  private async loadPoints(userId: number, tripId: number, range?: { from: Date; to: Date }) {
    const rows = await prisma.tripTrackPoint.findMany({
      where: {
        tripId,
        userId,
        ...(range ? { recordedAt: { gte: range.from, lt: range.to } } : {}),
      },
      orderBy: { recordedAt: 'asc' },
      select: { latitude: true, longitude: true, accuracy: true, recordedAt: true },
    });
    return rows.map((r) => ({
      latitude: toNumber(r.latitude),
      longitude: toNumber(r.longitude),
      accuracy: r.accuracy,
      recordedAt: r.recordedAt,
    }));
  }

  /**
   * Which days of the trip have a recorded route, with distance per day.
   * Days are calendar days in the trip's zone (requested, then trip, then user).
   */
  async getTrackSummary(userId: number, tripId: number, timezone?: string) {
    await verifyTripAccessWithPermission(userId, tripId, 'view');
    const tz = await this.loadTripZone(userId, tripId, timezone);
    const points = await this.loadPoints(userId, tripId);

    const byDay = new Map<string, typeof points>();
    for (const p of points) {
      const key = dayKeyInTimezone(p.recordedAt, tz);
      if (!key) continue;
      const list = byDay.get(key);
      if (list) list.push(p);
      else byDay.set(key, [p]);
    }

    const days = [...byDay.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, dayPoints]) => {
        const route = buildRoute(dayPoints, { maxPoints: 1 });
        return { date, pointCount: dayPoints.length, distanceMeters: route.distanceMeters };
      })
      // A day with no drawable line (one stray fix, all poor accuracy) is not a day with a track.
      .filter((d) => d.distanceMeters > 0);

    return {
      timezone: tz,
      days,
      totalDistanceMeters: days.reduce((sum, d) => sum + d.distanceMeters, 0),
    };
  }

  /**
   * The simplified route of one day, or of the whole trip when `date` is omitted.
   * Split at long gaps and impossible jumps; poor-accuracy fixes are dropped.
   */
  async getRoute(
    userId: number,
    tripId: number,
    date?: string,
    timezone?: string
  ): Promise<RouteResult & { date: string | null; timezone: string }> {
    await verifyTripAccessWithPermission(userId, tripId, 'view');
    const tz = await this.loadTripZone(userId, tripId, timezone);

    if (!date) {
      const route = buildRoute(await this.loadPoints(userId, tripId), {
        epsilonM: TRIP_EPSILON_M,
        maxPoints: TRIP_MAX_POINTS,
      });
      return { ...route, date: null, timezone: tz };
    }

    const window = this.dayWindow(date, tz);
    const points = await this.loadPoints(userId, tripId, {
      from: new Date(window.dayStartMs),
      to: new Date(window.dayEndMs),
    });
    return { ...buildRoute(points), date, timezone: tz };
  }

  /**
   * "From your route" for one day: planned items the trail never came near
   * (only when the trail covers the day well) and long stops that match no
   * item, stay or place. Read only; edit access is what the UI needs to act.
   */
  async getVisits(
    userId: number,
    tripId: number,
    date: string,
    timezone?: string
  ): Promise<VisitDetection & { date: string; timezone: string }> {
    await verifyTripAccessWithPermission(userId, tripId, 'view');
    const tz = await this.loadTripZone(userId, tripId, timezone);
    const window = this.dayWindow(date, tz);

    const points = await this.loadPoints(userId, tripId, {
      from: new Date(window.dayStartMs),
      to: new Date(window.dayEndMs),
    });
    if (points.length === 0) {
      return {
        date,
        timezone: tz,
        coverage: { fraction: 0, good: false },
        skipped: [],
        stops: [],
      };
    }

    // Wide on both sides: an item's own zone can put it on `date` while its instant is outside our window.
    const wideFrom = new Date(window.dayStartMs - 36 * 3600_000);
    const wideTo = new Date(window.dayEndMs + 36 * 3600_000);

    const [activities, lodgings, transports, places] = await Promise.all([
      prisma.activity.findMany({
        where: { tripId, startTime: { gte: wideFrom, lt: wideTo }, locationId: { not: null } },
        select: {
          id: true,
          name: true,
          allDay: true,
          startTime: true,
          endTime: true,
          timezone: true,
          location: { select: { latitude: true, longitude: true } },
        },
      }),
      prisma.lodging.findMany({
        where: { tripId, checkInDate: { lt: wideTo }, checkOutDate: { gte: wideFrom } },
        select: {
          checkInDate: true,
          checkOutDate: true,
          timezone: true,
          location: { select: { latitude: true, longitude: true } },
        },
      }),
      prisma.transportation.findMany({
        where: {
          tripId,
          OR: [
            { scheduledStart: { gte: wideFrom, lt: wideTo } },
            { scheduledEnd: { gte: wideFrom, lt: wideTo } },
          ],
        },
        select: {
          scheduledStart: true,
          scheduledEnd: true,
          startTimezone: true,
          endTimezone: true,
          startLocation: { select: { latitude: true, longitude: true } },
          endLocation: { select: { latitude: true, longitude: true } },
        },
      }),
      prisma.location.findMany({
        where: { tripId, latitude: { not: null }, longitude: { not: null } },
        select: { latitude: true, longitude: true },
      }),
    ]);

    const tzFor = (entityTz: string | null | undefined) => resolveTimezone(entityTz, tz);
    const coord = (loc: { latitude: unknown; longitude: unknown } | null): LatLng | null =>
      loc && hasCoords(loc) ? { latitude: toNumber(loc.latitude), longitude: toNumber(loc.longitude) } : null;

    const items: PlannedItemInput[] = [];
    for (const a of activities) {
      const point = coord(a.location);
      if (!point || dayKeyInTimezone(a.startTime, tzFor(a.timezone)) !== date) continue;
      items.push({
        id: a.id,
        name: a.name,
        ...point,
        startMs: a.allDay || !a.startTime ? null : a.startTime.getTime(),
        endMs: a.allDay || !a.endTime ? null : a.endTime.getTime(),
      });
    }

    const ignorePlaces: LatLng[] = [];
    for (const l of lodgings) {
      const lz = tzFor(l.timezone);
      const inKey = dayKeyInTimezone(l.checkInDate, lz);
      const outKey = dayKeyInTimezone(l.checkOutDate, lz);
      const point = coord(l.location);
      if (point && inKey && outKey && inKey <= date && date <= outKey) ignorePlaces.push(point);
    }
    for (const t of transports) {
      const startsToday = dayKeyInTimezone(t.scheduledStart, tzFor(t.startTimezone)) === date;
      const endsToday = dayKeyInTimezone(t.scheduledEnd, tzFor(t.endTimezone)) === date;
      if (!startsToday && !endsToday) continue;
      for (const loc of [t.startLocation, t.endLocation]) {
        const point = coord(loc);
        if (point) ignorePlaces.push(point);
      }
    }

    const knownPlaces = places.map((p) => coord(p)).filter((p): p is LatLng => p !== null);

    return { date, timezone: tz, ...detectVisits({ points, window, items, knownPlaces, ignorePlaces }) };
  }
}

export default new TrackInsightsService();
