import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import locationService from '../../services/location.service';
import entityLinkService from '../../services/entityLink.service';
import customItemService from '../../services/customItem.service';
import journalService from '../../services/journalEntry.service';
import foodLogService from '../../services/foodLog.service';
import expenseService from '../../services/expense.service';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { buildUnscheduledChronicle, type ChronicleBlock } from '../../utils/dayChronicle';

/**
 * The items with no day yet, as the Chronicle's Triage tray lists them. The No day yet tab, its
 * count and the Day plan tab's list all read this, so they cannot disagree with the tray.
 *
 * The queries use the same keys as the trip page and the Chronicle, so nothing is fetched twice.
 */
export function useUnscheduledBlocks(tripId: number, tripTimezone?: string | null) {
  const enabled = Boolean(tripId) && !Number.isNaN(tripId);
  const resolveTz = useTimezoneResolver();

  const activities = useQuery({
    queryKey: ['activities', tripId],
    queryFn: () => activityService.getActivitiesByTrip(tripId),
    enabled,
  });
  const transportation = useQuery({
    queryKey: ['transportation', tripId],
    queryFn: () => transportationService.getTransportationByTrip(tripId),
    enabled,
  });
  const locations = useQuery({
    queryKey: ['locations', tripId],
    queryFn: () => locationService.getLocationsByTrip(tripId),
    enabled,
  });
  const locationLinks = useQuery({
    queryKey: ['locationLinks', tripId],
    queryFn: () => entityLinkService.getLinksByTargetType(tripId, 'LOCATION'),
    enabled,
  });
  const customItems = useQuery({
    queryKey: ['customItems', tripId],
    queryFn: () => customItemService.getCustomItemsByTrip(tripId),
    enabled,
  });
  const journalEntries = useQuery({
    queryKey: ['journal', tripId],
    queryFn: () => journalService.getJournalEntriesByTrip(tripId),
    enabled,
  });
  const foodLogs = useQuery({
    queryKey: ['food-log', 'trip', tripId],
    queryFn: () => foodLogService.getEntriesByTrip(tripId),
    enabled,
  });
  const expenses = useQuery({
    queryKey: ['expenses', tripId],
    queryFn: () => expenseService.getExpensesByTrip(tripId),
    enabled,
  });

  const blocks = useMemo<ChronicleBlock[]>(
    () =>
      buildUnscheduledChronicle({
        activities: activities.data ?? [],
        transportation: transportation.data ?? [],
        customItems: customItems.data ?? [],
        foodLogs: foodLogs.data ?? [],
        journalEntries: journalEntries.data ?? [],
        expenses: expenses.data ?? [],
        locations: locations.data ?? [],
        locationLinks: locationLinks.data ?? [],
        resolveTimezone: (entityTimezone) => resolveTz(entityTimezone, tripTimezone),
      }),
    [
      activities.data,
      transportation.data,
      customItems.data,
      foodLogs.data,
      journalEntries.data,
      expenses.data,
      locations.data,
      locationLinks.data,
      resolveTz,
      tripTimezone,
    ]
  );

  const isLoading =
    enabled &&
    (activities.isLoading ||
      transportation.isLoading ||
      customItems.isLoading ||
      journalEntries.isLoading ||
      foodLogs.isLoading ||
      expenses.isLoading);

  return { blocks, isLoading };
}
