import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import tripService from '../services/trip.service';
import { TripStatus } from '../types/trip';
import type { Trip } from '../types/trip';
import { dayKeyInTimezone, resolveTimezone } from '../utils/timezone';
import { getTripDayInfo } from '../utils/tripDayNumber';
import { queryKeys } from '../lib/queryKeys';

/**
 * Rank a trip by how likely it is to be the one the user wants to log against.
 * Lower sorts first. Trips outside these statuses are never candidates.
 */
const STATUS_RANK: Partial<Record<Trip['status'], number>> = {
  [TripStatus.IN_PROGRESS]: 0,
  [TripStatus.PLANNED]: 1,
  [TripStatus.PLANNING]: 2,
};

/**
 * Pick the trip a capture should attach to: an in-progress trip if there is
 * one, otherwise the soonest planned/planning trip. Ties break on the earlier
 * start date, and undated trips sort last within their status.
 */
function pickActiveTrip(trips: Trip[]): Trip | null {
  const candidates = trips.filter(
    (trip) => !trip.archived && STATUS_RANK[trip.status] !== undefined
  );
  if (candidates.length === 0) return null;

  return candidates.reduce((best, trip) => {
    const bestRank = STATUS_RANK[best.status] ?? Number.MAX_SAFE_INTEGER;
    const tripRank = STATUS_RANK[trip.status] ?? Number.MAX_SAFE_INTEGER;
    if (tripRank !== bestRank) return tripRank < bestRank ? trip : best;

    const bestStart = best.startDate ? Date.parse(best.startDate) : Number.MAX_SAFE_INTEGER;
    const tripStart = trip.startDate ? Date.parse(trip.startDate) : Number.MAX_SAFE_INTEGER;
    return tripStart < bestStart ? trip : best;
  });
}

/**
 * Day-of-trip for a trip that is under way, 1-indexed, or null when the trip has no start date,
 * has not begun, or is over. "Today" is the calendar day in `timezone` (pass the zone the screen
 * resolved: trip, then user), not the UTC day, and the day is numbered from the trip's start date
 * by the same helper the dashboard header and the Chronicle use. A trip with no end date stays
 * under way after it starts. Trip start/end are `@db.Date` values stored at UTC midnight, so they
 * are read as calendar dates (the date-only exception in CLAUDE.md).
 */
export function getDayOfTrip(
  trip: Trip | null | undefined,
  now: Date = new Date(),
  timezone?: string
): number | null {
  if (!trip?.startDate) return null;

  const today = dayKeyInTimezone(now.toISOString(), timezone ?? resolveTimezone(trip.timezone));
  if (!today) return null;

  const info = getTripDayInfo(today, trip.startDate, trip.endDate);
  if (info.number != null) return info.number;
  if (info.position === 'after' && !trip.endDate) {
    const start = Date.parse(`${trip.startDate.split('T')[0]}T00:00:00Z`);
    const day = Date.parse(`${today}T00:00:00Z`);
    if (Number.isNaN(start) || Number.isNaN(day)) return null;
    return Math.round((day - start) / 86_400_000) + 1;
  }
  return null;
}

/** Total nights a trip spans, or null when either end of the range is unset. */
export function getTripLength(trip: Trip | null | undefined): number | null {
  if (!trip?.startDate || !trip?.endDate) return null;

  const start = Date.parse(trip.startDate.split('T')[0] + 'T00:00:00Z');
  const end = Date.parse(trip.endDate.split('T')[0] + 'T00:00:00Z');
  if (Number.isNaN(start) || Number.isNaN(end)) return null;

  return Math.floor((end - start) / 86_400_000) + 1;
}

/**
 * The trip a capture should be filed under.
 *
 * When the user is already inside a trip, that trip wins — logging from a trip
 * screen must never file the entry against a different trip. Everywhere else it
 * falls back to the in-progress (or soonest upcoming) trip so capture works
 * from the dashboard without first navigating.
 */
export function useActiveTrip(
  options: { enabled?: boolean } = {}
): { trip: Trip | null; isLoading: boolean } {
  // Callers mounted outside ProtectedRoute (the mobile shell) must pass
  // `enabled` so this does not fire an authenticated request on the login page.
  const { enabled = true } = options;

  // Read the trip id off the path rather than via useParams: the mobile shell
  // mounts this hook outside <Routes>, where there is no matched route to read
  // params from.
  const { pathname } = useLocation();
  const routeTripId = pathname.match(/^\/trips\/(\d+)(?:\/|$)/)?.[1] ?? null;

  const { data: trips, isLoading: isListLoading } = useQuery({
    queryKey: queryKeys.trips.activeCandidates(),
    queryFn: async () => {
      const response = await tripService.getTrips({ limit: 50, sort: 'startDate-asc' });
      return response.trips;
    },
    staleTime: 5 * 60 * 1000,
    enabled,
  });

  const fromRoute = routeTripId
    ? trips?.find((trip) => trip.id === Number(routeTripId)) ?? null
    : null;

  // Inside a trip route the trip may not be in the candidate page (archived,
  // completed, or past the 50-trip window). Fetch it directly in that case so
  // the sheet still names the right target.
  const needsDirectFetch = enabled && Boolean(routeTripId) && !fromRoute && !isListLoading;
  const { data: routeTrip, isLoading: isRouteLoading } = useQuery({
    queryKey: queryKeys.trips.detail(Number(routeTripId)),
    queryFn: () => tripService.getTripById(Number(routeTripId)),
    enabled: needsDirectFetch && Number.isFinite(Number(routeTripId)),
  });

  if (routeTripId) {
    return {
      trip: fromRoute ?? routeTrip ?? null,
      isLoading: isListLoading || isRouteLoading,
    };
  }

  return {
    trip: trips ? pickActiveTrip(trips) : null,
    isLoading: isListLoading,
  };
}
