import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from './queryKeys';

/**
 * Refresh everything that shows a trip's items after one was added, edited,
 * moved or deleted. Views that load their own data (the Timeline) call
 * this so the Chronicle, which reads cached per-type queries, never shows
 * stale items.
 */
export function invalidateTripItems(queryClient: QueryClient, tripId: number): Promise<void[]> {
  const keys = [
    queryKeys.trips.detail(tripId),
    queryKeys.tripItems.activities(tripId),
    queryKeys.tripItems.transportation(tripId),
    queryKeys.tripItems.lodging(tripId),
    queryKeys.tripItems.journal(tripId),
    queryKeys.tripItems.customItems(tripId),
    queryKeys.tripItems.locations(tripId),
    queryKeys.tripItems.openingChecks(tripId),
    queryKeys.tripItems.locationLinks(tripId),
    queryKeys.tripItems.linkSummary(tripId),
    queryKeys.tripItems.budgetSummary(tripId),
    queryKeys.tripItems.expenses(tripId),
    queryKeys.tripItems.deadlines(tripId),
    queryKeys.tripItems.validation(tripId),
    queryKeys.tripItems.validationStatus(tripId),
    queryKeys.tripItems.foodLog(tripId),
    queryKeys.placesVisited.locations(),
    queryKeys.placesVisited.allTrips(),
    queryKeys.placesVisited.favorites(),
    queryKeys.placesVisited.transportation(),
  ];

  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

export default invalidateTripItems;
