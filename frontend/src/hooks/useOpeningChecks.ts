import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import openingChecksService from '../services/openingChecks.service';
import type { ActivityOpeningCheck } from '../types/openingCheck';
import type { ChronicleBlock } from '../utils/dayChronicle';

/** Scoped by trip id and listed in `invalidateTripItems`, so editing an activity or its place refreshes it. */
export const openingChecksQueryKey = (tripId: number) => ['openingChecks', tripId] as const;

/**
 * The opening-hours verdicts for a trip's activities, as a lookup by Chronicle block. Only
 * activity blocks have one. A failed request leaves it empty and says nothing: a verdict is a
 * nicety, and no verdict reads the same as "unknown".
 */
export function useOpeningChecks(tripId: number): (block: ChronicleBlock) => ActivityOpeningCheck | undefined {
  const { data } = useQuery({
    queryKey: openingChecksQueryKey(tripId),
    queryFn: () => openingChecksService.getTripOpeningChecks(tripId),
    enabled: Number.isFinite(tripId) && tripId > 0,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const byActivity = useMemo(() => new Map((data?.checks ?? []).map((c) => [c.activityId, c])), [data]);
  return useCallback(
    (block: ChronicleBlock) => (block.entityType === 'activity' ? byActivity.get(block.entityId) : undefined),
    [byActivity]
  );
}
