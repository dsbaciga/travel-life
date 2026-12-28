import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../lib/queryKeys";
import tripService from "../../services/trip.service";
import locationService from "../../services/location.service";
import photoService from "../../services/photo.service";
import activityService from "../../services/activity.service";
import transportationService from "../../services/transportation.service";
import lodgingService from "../../services/lodging.service";
import journalService from "../../services/journalEntry.service";
import tagService from "../../services/tag.service";
import companionService from "../../services/companion.service";
import checklistService from "../../services/checklist.service";
import expenseService from "../../services/expense.service";
import { useShowBudget } from "../../hooks/useShowBudget";

/**
 * Shared TanStack Query hooks for TripDetailPage: the trip and the lists the Chronicle is given.
 *
 * @param tripId - Numeric trip identifier
 * @returns Trip entities, the trip's loading flag, the photo total and the budget summary
 */
export function useTripDetailQueries(tripId: number) {
  const enabled = Boolean(tripId) && !Number.isNaN(tripId);
  const showBudget = useShowBudget();

  const { data: trip, isLoading: isTripLoading } = useQuery({
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: () => tripService.getTripById(tripId),
    enabled,
  });

  const { data: locations = [] } = useQuery({
    queryKey: queryKeys.tripItems.locations(tripId),
    queryFn: () => locationService.getLocationsByTrip(tripId),
    enabled,
  });

  const { data: activitiesData } = useQuery({
    queryKey: queryKeys.tripItems.activities(tripId),
    queryFn: () => activityService.getActivitiesByTrip(tripId),
    enabled,
  });

  const { data: transportationData } = useQuery({
    queryKey: queryKeys.tripItems.transportation(tripId),
    queryFn: () => transportationService.getTransportationByTrip(tripId),
    enabled,
  });

  const { data: lodgingData } = useQuery({
    queryKey: queryKeys.tripItems.lodging(tripId),
    queryFn: () => lodgingService.getLodgingByTrip(tripId),
    enabled,
  });

  const { data: journalData } = useQuery({
    queryKey: queryKeys.tripItems.journal(tripId),
    queryFn: () => journalService.getJournalEntriesByTrip(tripId),
    enabled,
  });

  const { data: tags = [] } = useQuery({
    queryKey: queryKeys.tripItems.tags(tripId),
    queryFn: () => tagService.getTagsByTrip(tripId),
    enabled,
  });

  const { data: checklists = [] } = useQuery({
    queryKey: queryKeys.tripItems.checklists(tripId),
    queryFn: () => checklistService.getChecklistsByTripId(tripId),
    enabled,
  });

  const { data: companionsData } = useQuery({
    queryKey: queryKeys.tripItems.companions(tripId),
    queryFn: () => companionService.getCompanionsByTrip(tripId),
    enabled,
  });

  const { data: albumsData } = useQuery({
    queryKey: queryKeys.tripItems.albums(tripId),
    queryFn: () => photoService.getAlbumsByTrip(tripId),
    enabled,
  });

  const { data: budgetSummary } = useQuery({
    queryKey: queryKeys.tripItems.budgetSummary(tripId),
    queryFn: () => expenseService.getBudgetSummary(tripId),
    enabled: enabled && showBudget,
  });

  // Only surface budget data when costs are shown and there is a budget set or recorded spending
  const budgetData = useMemo(() => {
    if (!showBudget || !budgetSummary) return null;
    if (budgetSummary.budget === null && budgetSummary.spent <= 0) return null;
    return budgetSummary;
  }, [showBudget, budgetSummary]);

  const totalPhotosCount = albumsData?.totalCount ?? 0;

  return {
    trip,
    isTripLoading,
    locations,
    activitiesData,
    transportationData,
    lodgingData,
    journalData,
    tags,
    checklists,
    companionsData,
    totalPhotosCount,
    budgetData,
  };
}
