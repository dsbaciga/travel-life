import { useQuery } from '@tanstack/react-query';
import tripCitiesService from '../services/tripCities.service';
import { tripCitiesQueryKey } from './usePlaces';

/**
 * A trip's places grouped by city. Always refetched when a view mounts, so it never shows an
 * item at a place it has since left; saves also invalidate it (see `useInvalidatePlaces`).
 */
export function useTripCities(tripId: number) {
  return useQuery({
    queryKey: tripCitiesQueryKey(tripId),
    queryFn: () => tripCitiesService.getTripCities(tripId),
    enabled: Number.isFinite(tripId) && tripId > 0,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}
