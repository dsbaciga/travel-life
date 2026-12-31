import { useQuery } from '@tanstack/react-query';
import activityService from '../services/activity.service';
import transportationService from '../services/transportation.service';
import lodgingService from '../services/lodging.service';
import locationService from '../services/location.service';
import entityLinkService from '../services/entityLink.service';
import customItemService from '../services/customItem.service';
import journalService from '../services/journalEntry.service';
import foodLogService from '../services/foodLog.service';
import { useShowBudget } from './useShowBudget';
import expenseService from '../services/expense.service';
import { queryKeys } from '../lib/queryKeys';

/**
 * Whether the trip's places are in. Only they say which are marked "exclude from map", so a map must
 * not draw pins before then. 'error' also covers a request paused while offline.
 */
export type PlacesStatus = 'pending' | 'error' | 'success';

/**
 * The lists a day agenda is built from, for one trip: everything the Chronicle puts on a day.
 *
 * Activities, transportation, lodging and locations use the same query keys
 * as the trip detail page (`useTripDetailQueries`), so opening the trip from
 * Today, or Today after the trip, reuses the cache instead of refetching.
 */
export function useTripAgendaData(tripId: number | null | undefined) {
  const enabled = typeof tripId === 'number' && tripId > 0;
  const id = tripId ?? 0;
  const showCosts = useShowBudget();

  const activities = useQuery({
    queryKey: queryKeys.tripItems.activities(id),
    queryFn: () => activityService.getActivitiesByTrip(id),
    enabled,
  });
  const transportation = useQuery({
    queryKey: queryKeys.tripItems.transportation(id),
    queryFn: () => transportationService.getTransportationByTrip(id),
    enabled,
  });
  const lodging = useQuery({
    queryKey: queryKeys.tripItems.lodging(id),
    queryFn: () => lodgingService.getLodgingByTrip(id),
    enabled,
  });
  const locations = useQuery({
    queryKey: queryKeys.tripItems.locations(id),
    queryFn: () => locationService.getLocationsByTrip(id),
    enabled,
  });
  const locationLinks = useQuery({
    queryKey: queryKeys.tripItems.locationLinks(id),
    queryFn: () => entityLinkService.getLinksByTargetType(id, 'LOCATION'),
    enabled,
  });

  // The rest of what a day holds in the Chronicle. Same keys as the Chronicle and the trip page.
  const customItems = useQuery({
    queryKey: queryKeys.tripItems.customItems(id),
    queryFn: () => customItemService.getCustomItemsByTrip(id),
    enabled,
  });
  const journalEntries = useQuery({
    queryKey: queryKeys.tripItems.journal(id),
    queryFn: () => journalService.getJournalEntriesByTrip(id),
    enabled,
  });
  const foodLogs = useQuery({
    queryKey: queryKeys.tripItems.foodLog(id),
    queryFn: () => foodLogService.getEntriesByTrip(id),
    enabled,
  });
  const expenses = useQuery({
    queryKey: queryKeys.tripItems.expenses(id),
    queryFn: () => expenseService.getExpensesByTrip(id),
    enabled: enabled && showCosts,
  });

  const placesStatus: PlacesStatus = locations.data
    ? 'success'
    : locations.isError || locations.fetchStatus === 'paused'
      ? 'error'
      : 'pending';

  return {
    activities: activities.data ?? [],
    transportation: transportation.data ?? [],
    lodging: lodging.data ?? [],
    locations: locations.data ?? [],
    placesStatus,
    // Links only add pins; without them the agenda still lists every item.
    locationLinks: locationLinks.data ?? [],
    // Like the links, these only add rows; a failed one leaves the day without them.
    customItems: customItems.data ?? [],
    journalEntries: journalEntries.data ?? [],
    foodLogs: foodLogs.data ?? [],
    // None for a user who hides costs, even when they are cached.
    expenses: showCosts ? (expenses.data ?? []) : [],
    isLoading:
      enabled &&
      (activities.isLoading || transportation.isLoading || lodging.isLoading),
    isError: activities.isError || transportation.isError || lodging.isError,
  };
}
