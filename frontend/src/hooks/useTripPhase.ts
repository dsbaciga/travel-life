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

/**
 * Keeps the override somewhere other than this hook, e.g. in the URL. `value` is the current
 * override (null for none); `onChange` receives the phase the user picked.
 */
export interface ControlledTripPhase {
  value: TripPhase | null;
  /** `defaultPhase` is passed along so the caller can drop an override that matches it. */
  onChange: (next: TripPhase, defaultPhase: TripPhase) => void;
}

export function useTripPhase(
  trip: Pick<Trip, 'id' | 'status' | 'startDate' | 'endDate' | 'timezone'> | null | undefined,
  controlled?: ControlledTripPhase
) {
  const resolveTz = useTimezoneResolver();
  const timezone = resolveTz(trip?.timezone);
  const defaultPhase = useMemo(() => deriveDefaultTripPhase(trip, new Date(), timezone), [trip, timezone]);
  const [localOverride, setLocalOverride] = useState<TripPhase | null>(null);

  // Reset manual override when switching to a different trip
  useEffect(() => {
    setLocalOverride(null);
  }, [trip?.id]);

  const override = controlled ? controlled.value : localOverride;
  return {
    phase: override ?? defaultPhase,
    defaultPhase,
    isOverridden: override !== null,
    setPhase: (next: TripPhase) => (controlled ? controlled.onChange(next, defaultPhase) : setLocalOverride(next)),
  };
}
