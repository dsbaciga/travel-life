import type { QueryClient } from '@tanstack/react-query';

/**
 * Query keys (all scoped by trip id) that read trip items: the trip itself,
 * the per-type lists the Chronicle and the managers share, and the things
 * derived from them (budget summary, validation, link summary, locations).
 */
const TRIP_ITEM_QUERY_KEYS = [
  'trip',
  'activities',
  'transportation',
  'lodging',
  'journal',
  'customItems',
  'locations',
  'openingChecks',
  'locationLinks',
  'tripLinkSummary',
  'budget-summary',
  'expenses',
] as const;

/**
 * Refresh everything that shows a trip's items after one was added, edited,
 * moved or deleted. Views that load their own data (the Timeline) call
 * this so the Chronicle, which reads cached per-type queries, never shows
 * stale items.
 */
export function invalidateTripItems(queryClient: QueryClient, tripId: number): Promise<void[]> {
  return Promise.all([
    ...TRIP_ITEM_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key, tripId] })),
    queryClient.invalidateQueries({ queryKey: ['deadlines', 'trip', tripId] }),
    // The attention card reads 'tripValidation'; 'trip-validation' is the older spelling.
    queryClient.invalidateQueries({ queryKey: ['tripValidation', tripId] }),
    queryClient.invalidateQueries({ queryKey: ['trip-validation', tripId] }),
    queryClient.invalidateQueries({ queryKey: ['food-log', 'trip', tripId] }),
  ]);
}

export default invalidateTripItems;
