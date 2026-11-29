import { useMemo, useState, useEffect } from 'react';
import { TripStatus, type Trip } from '../types/trip';

export type TripPhase = 'plan' | 'go' | 'relive';

/**
 * Derives the default lifecycle phase for a trip from its status and date window.
 */
export function deriveDefaultTripPhase(
  trip: Pick<Trip, 'status' | 'startDate' | 'endDate'> | null | undefined,
  now: Date = new Date()
): TripPhase {
  if (!trip) return 'plan';
  if (trip.status === TripStatus.IN_PROGRESS) return 'go';
  if (trip.status === TripStatus.COMPLETED) return 'relive';

  if (trip.startDate) {
    const startKey = trip.startDate.split('T')[0];
    const endKey = trip.endDate ? trip.endDate.split('T')[0] : startKey;
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    if (todayKey >= startKey && todayKey <= endKey) return 'go';
    if (endKey && todayKey > endKey && trip.status !== TripStatus.PLANNING && trip.status !== TripStatus.DREAM) {
      return 'relive';
    }
  }

  return 'plan';
}

export function useTripPhase(trip: Pick<Trip, 'id' | 'status' | 'startDate' | 'endDate'> | null | undefined) {
  const defaultPhase = useMemo(() => deriveDefaultTripPhase(trip), [trip]);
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
