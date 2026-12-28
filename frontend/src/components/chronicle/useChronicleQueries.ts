import { useQuery } from '@tanstack/react-query';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import type { TripExpense } from '../../types/expense';
import entityLinkService from '../../services/entityLink.service';
import savedLinkService from '../../services/savedLink.service';
import customItemService from '../../services/customItem.service';
import bookingDeadlineService from '../../services/bookingDeadline.service';

/** One stable empty list, so the memos built from it hold while there is nothing to show. */
const NO_EXPENSES: TripExpense[] = [];

/**
 * Shared TanStack Query hooks for TripChronicleView's trip-scoped auxiliary data
 * (links, food log, expenses, saved links, custom items, and booking deadlines).
 */
export function useChronicleQueries(tripId: number, showBudget = true) {
  const locationLinksQuery = useQuery({
    queryKey: ['locationLinks', tripId],
    queryFn: () => entityLinkService.getLinksByTargetType(tripId, 'LOCATION'),
  });
  const foodLogsQuery = useQuery({
    queryKey: ['food-log', 'trip', tripId],
    queryFn: () => foodLogService.getEntriesByTrip(tripId),
  });
  const expensesQuery = useQuery({
    queryKey: ['expenses', tripId],
    queryFn: () => expenseService.getExpensesByTrip(tripId),
    enabled: showBudget,
  });
  const savedLinksQuery = useQuery({
    queryKey: ['savedLinks', tripId],
    queryFn: () => savedLinkService.getSavedLinksByTrip(tripId),
  });
  // Same keys as the trip page and the Deadlines tab, so nothing is fetched twice.
  const customItemsQuery = useQuery({
    queryKey: ['customItems', tripId],
    queryFn: () => customItemService.getCustomItemsByTrip(tripId),
  });
  const deadlinesQuery = useQuery({
    queryKey: ['deadlines', 'trip', tripId],
    queryFn: () => bookingDeadlineService.getDeadlinesByTrip(tripId),
  });
  const activityLinksQuery = useQuery({
    queryKey: ['activityLinks', tripId],
    queryFn: () => entityLinkService.getLinksByTargetType(tripId, 'ACTIVITY'),
  });

  // A failed or still-loading query must not read as an empty day.
  const dataQueries = [
    locationLinksQuery,
    foodLogsQuery,
    // While costs are hidden its request is off, but a cached failure would still count.
    ...(showBudget ? [expensesQuery] : []),
    savedLinksQuery,
    customItemsQuery,
    deadlinesQuery,
  ];
  const dataLoading = dataQueries.some((q) => q.isLoading);
  const failedQueries = dataQueries.filter((q) => q.isError && q.data === undefined);
  const dataFailed = failedQueries.length > 0;
  const dataReady = !dataLoading && !dataFailed;
  const retryFailedQueries = () => {
    void Promise.all(failedQueries.map((q) => q.refetch()));
  };

  return {
    locationLinks: locationLinksQuery.data ?? [],
    activityLinks: activityLinksQuery.data ?? [],
    foodLogs: foodLogsQuery.data ?? [],
    expenses: (showBudget ? expensesQuery.data : undefined) ?? NO_EXPENSES,
    savedLinks: savedLinksQuery.data ?? [],
    customItems: customItemsQuery.data ?? [],
    deadlines: deadlinesQuery.data ?? [],
    dataLoading,
    dataFailed,
    dataReady,
    retryFailedQueries,
  };
}
