import { useMemo, useState, useEffect } from 'react';
import { TripStatus, type Trip } from '../types/trip';
import { dayKeyInTimezone } from '../utils/timezone';
import { useTimezoneResolver } from './useTimezoneResolver';

export type TripPhase = 'plan' | 'go' | 'relive';

/**
 * Derives the default lifecycle phase for a trip from its status and date window.
 *
 * `timezone` is the zone "today" is measured in (resolve it with
 * `useTimezoneResolver`); trip start/end are date-only, so their YYYY-MM-DD
 * keys compare directly against today's key in that zone.
 */
export function deriveDefaultTripPhase(
  trip: Pick<Trip, 'status' | 'startDate' | 'endDate'> | null | undefined,
  now: Date = new Date(),
  timezone?: string | null
): TripPhase {
  if (!trip) return 'plan';
  if (trip.status === TripStatus.IN_PROGRESS) return 'go';
  if (trip.status === TripStatus.COMPLETED) return 'relive';

  if (trip.startDate) {
    const startKey = trip.startDate.split('T')[0];
    const endKey = trip.endDate ? trip.endDate.split('T')[0] : startKey;
    const todayKey = dayKeyInTimezone(now.toISOString(), timezone);
    if (!todayKey) return 'plan';
    if (todayKey >= startKey && todayKey <= endKey) return 'go';
    if (endKey && todayKey > endKey && trip.status !== TripStatus.PLANNING && trip.status !== TripStatus.DREAM) {
      return 'relive';
    }
  }

  return 'plan';
}

export function useTripPhase(
  trip: Pick<Trip, 'id' | 'status' | 'startDate' | 'endDate' | 'timezone'> | null | undefined
) {
  const resolveTz = useTimezoneResolver();
  const timezone = resolveTz(trip?.timezone);
  const defaultPhase = useMemo(() => deriveDefaultTripPhase(trip, new Date(), timezone), [trip, timezone]);
  const [override, setOverride] = useState<TripPhase | null>(null);

  // Reset manual override when switching to a different trip
  useEffect(() => {
    setOverride(null);
  }, [trip?.id]);

  return {
    phase: override ?? defaultPhase,
    defaultPhase,
    isOverridden: override !== null,
    setPhase: (next: TripPhase) => setOverride(next),
  };
}
