import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import entityLinkService from '../services/entityLink.service';
import photoService from '../services/photo.service';
import expenseService from '../services/expense.service';
import checklistService from '../services/checklist.service';
import collaborationService from '../services/collaboration.service';
import { useShowBudget } from './useShowBudget';
import { usePlaces } from './usePlaces';
import { queryKeys } from '../lib/queryKeys';
import {
  countUndismissedAlbumSuggestions,
  hasAutoCheckChecklists,
  planWrapUpSteps,
  type WrapUpStepId,
} from '../utils/tripWrapUp';

/**
 * Works out which wrap-up steps have something to do. Every source is asked once when the flow
 * opens and the answer is frozen, so a step does not vanish (and shift the others) the moment
 * the user applies it. A source that fails or is not available to this user leaves its step out
 * rather than showing it broken.
 */
export function useWrapUpPlan(tripId: number, enabled: boolean) {
  const showCosts = useShowBudget();
  const opts = { enabled, staleTime: 0, gcTime: 0, retry: false } as const;

  const photos = useQuery({
    queryKey: queryKeys.wrapUp.photoSuggestions(tripId),
    queryFn: () => entityLinkService.getPhotoActivitySuggestions(tripId),
    ...opts,
  });
  const albums = useQuery({
    queryKey: queryKeys.wrapUp.albumSuggestions(tripId),
    queryFn: () => photoService.getAlbumSuggestions(tripId),
    ...opts,
  });
  const settle = useQuery({
    queryKey: queryKeys.tripItems.settleUp(tripId),
    queryFn: () => expenseService.getSettleUp(tripId),
    ...opts,
    enabled: enabled && showCosts,
  });
  const permission = useQuery({
    queryKey: queryKeys.trips.permission(tripId),
    queryFn: () => collaborationService.getPermissionLevel(tripId),
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const isOwner = permission.data?.isOwner === true;
  const checklists = useQuery({
    queryKey: queryKeys.wrapUp.checklists(),
    queryFn: () => checklistService.getChecklists(),
    // The auto-check works on the signed-in user's own lists and trips, so only the owner gets it.
    enabled: enabled && isOwner,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const places = usePlaces(tripId);

  const settled = (q: { isLoading: boolean; fetchStatus: string }) => !q.isLoading && q.fetchStatus !== 'fetching';
  const ready =
    enabled &&
    settled(photos) &&
    settled(albums) &&
    settled(settle) &&
    settled(permission) &&
    settled(places) &&
    (!isOwner || settled(checklists));

  const [steps, setSteps] = useState<WrapUpStepId[] | null>(null);
  useEffect(() => {
    if (!ready || steps) return;
    setSteps(
      planWrapUpSteps({
        photoMatches: photos.data?.suggestions.length,
        albumSuggestions: albums.data
          ? countUndismissedAlbumSuggestions(tripId, albums.data)
          : undefined,
        unratedPlaces: places.data?.filter((p) => p.rating == null).length,
        openPayments: showCosts ? settle.data?.transfers.length : 0,
        hasChecklists: isOwner && checklists.data ? hasAutoCheckChecklists(checklists.data) : false,
      })
    );
  }, [ready, steps, photos.data, albums.data, places.data, settle.data, checklists.data, isOwner, showCosts, tripId]);

  return { steps, isLoading: steps === null, isOwner };
}
