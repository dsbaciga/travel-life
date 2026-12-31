import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import tripTrackService from '../services/tripTrack.service';
import type { RecordedRoute, TrackSummary } from '../types/tripTrack';
import { queryKeys } from '../lib/queryKeys';

/** One key per signed-in user, so a shared browser keeps each person's choice. */
export const recordedRouteStorageKey = (userId: number | null | undefined) =>
  `chronicle-show-recorded-route:${userId ?? 'guest'}`;

function readPreference(key: string): boolean {
  try {
    const stored = localStorage.getItem(key);
    // On by default: a person who recorded a route wants to see it.
    return stored === null ? true : stored === '1';
  } catch {
    return true;
  }
}

/** "Show recorded route", remembered per user in this browser. */
export function useShowRecordedRoute(userId: number | null | undefined): [boolean, (next: boolean) => void] {
  const key = recordedRouteStorageKey(userId);
  const [stored, setStored] = useState(() => ({ key, value: readPreference(key) }));
  const value = stored.key === key ? stored.value : readPreference(key);
  const set = useCallback(
    (next: boolean) => {
      setStored({ key, value: next });
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        // Not saved, but the switch still works for this visit.
      }
    },
    [key]
  );
  return [value, set];
}

export interface UseRecordedRoute {
  /** The trip has a recorded route at this scope (the control and the legend show only then). */
  available: boolean;
  route: RecordedRoute | null;
  summary: TrackSummary | undefined;
}

/**
 * The signed-in user's recorded route for the day on screen (`scope` 'day') or the whole trip.
 * Quiet on failure: a trip with no track, or a server that cannot answer, simply has no route.
 */
export function useRecordedRoute(
  tripId: number,
  scope: 'day' | 'trip',
  dayKey: string | null,
  timezone: string
): UseRecordedRoute {
  const { data: summary } = useQuery({
    queryKey: queryKeys.tripItems.trackSummary(tripId, timezone),
    queryFn: () => tripTrackService.getSummary(tripId, timezone),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const hasTrack =
    scope === 'trip' ? (summary?.days.length ?? 0) > 0 : !!dayKey && !!summary?.days.some((d) => d.date === dayKey);

  const { data: route } = useQuery({
    queryKey: queryKeys.tripItems.trackRoute(tripId, scope === 'day' ? dayKey : 'trip', timezone),
    queryFn: () => tripTrackService.getRoute(tripId, scope === 'day' ? (dayKey ?? undefined) : undefined, timezone),
    enabled: hasTrack,
    staleTime: 5 * 60 * 1000,
    retry: false,
    // The app keeps the previous key's data by default; another day's route must not show under this one.
    placeholderData: undefined,
  });

  return { available: hasTrack && !!route && route.segments.length > 0, route: route ?? null, summary };
}
