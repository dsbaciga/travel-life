import { QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext } from 'react';
import locationService from '../services/location.service';
import type { Location } from '../types/location';
import { openingChecksQueryKey } from './useOpeningChecks';
import { queryKeys } from '../lib/queryKeys';

/** Query key of a trip's places. Shared by the trip page, the place picker and the Places view. */
export const placesQueryKey = (tripId: number) => ['locations', tripId] as const;

/** Query key of a trip's by-city grouping. */
export const tripCitiesQueryKey = (tripId: number) => ['tripCities', tripId] as const;

/** A trip's places (the same cache the trip page loads). */
export function usePlaces(tripId: number) {
  return useQuery({
    queryKey: placesQueryKey(tripId),
    queryFn: () => locationService.getLocationsByTrip(tripId),
    enabled: Number.isFinite(tripId) && tripId > 0,
  });
}

/**
 * Refreshes everything that shows a trip's places or the items grouped under them. Call it after
 * an item's place changes, or a place is created, edited or deleted. Does nothing where there is
 * no QueryClientProvider (a gallery or form rendered on its own), so a host never has to supply one.
 */
export function useInvalidatePlaces(tripId: number) {
  const queryClient = useContext(QueryClientContext);
  return useCallback(() => {
    void queryClient?.invalidateQueries({ queryKey: placesQueryKey(tripId) });
    void queryClient?.invalidateQueries({ queryKey: tripCitiesQueryKey(tripId) });
    // Opening hours come from the place, so its checks are stale once the place changes.
    void queryClient?.invalidateQueries({ queryKey: openingChecksQueryKey(tripId) });
    void queryClient?.invalidateQueries({ queryKey: queryKeys.placesVisited.locations() });
    void queryClient?.invalidateQueries({ queryKey: queryKeys.placesVisited.allTrips() });
    void queryClient?.invalidateQueries({ queryKey: queryKeys.placesVisited.favorites() });
  }, [queryClient, tripId]);
}

/** Adds a freshly created place to the cached list so pickers offer it straight away. */
export function useAddPlaceToCache(tripId: number) {
  const queryClient = useQueryClient();
  return useCallback(
    (place: Location) => {
      queryClient.setQueryData<Location[]>(placesQueryKey(tripId), (old) =>
        // Returning undefined leaves a list that was never loaded alone; the invalidate below loads it.
        old && !old.some((p) => p.id === place.id) ? [...old, place] : old
      );
      void queryClient.invalidateQueries({ queryKey: tripCitiesQueryKey(tripId) });
    },
    [queryClient, tripId]
  );
}
