import { useContext, useMemo } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { dayTravelTimeService } from '../services/dayTravelTime.service';
import { queryKeys } from '../lib/queryKeys';
import {
  gapTravelKey,
  gapTravelPair,
  type DayGap,
  type TravelEstimate,
} from '../utils/dayGaps';

/** The server's per-request cap on pairs. */
const MAX_PAIRS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A straight-line fallback (routing was busy or down) is asked for again after this long. */
const ESTIMATE_STALE_MS = 2 * 60 * 1000;
/**
 * Used when no QueryClientProvider is above (a bare stream in a test or story): the query is then
 * disabled anyway, so it never fetches, but `useQuery` still needs a client to exist.
 */
const FALLBACK_CLIENT = new QueryClient();

/**
 * Travel time for each gap of a day, by the gap's `afterKey`. One batched request per distinct set
 * of coordinates (rounded, so a tiny edit reuses the answer), cached for a day (a straight-line estimate only for a couple of minutes). While loading,
 * offline or on any error the map is empty, so the connector quietly shows free time only.
 */
export function useDayTravelTimes(tripId: number | undefined, gaps: DayGap[]): Map<string, TravelEstimate> {
  const wanted = useMemo(() => {
    const seen = new Map<string, { afterKey: string; pair: NonNullable<ReturnType<typeof gapTravelPair>> }[]>();
    const unique = new Map<string, NonNullable<ReturnType<typeof gapTravelPair>>>();
    gaps.forEach((gap) => {
      const pair = gapTravelPair(gap);
      if (pair && unique.size < MAX_PAIRS) {
        const key = gapTravelKey(pair);
        unique.set(key, pair);
        seen.set(key, [...(seen.get(key) ?? []), { afterKey: gap.afterKey, pair }]);
      }
    });
    return { unique, seen };
  }, [gaps]);

  const keys = Array.from(wanted.unique.keys());
  const client = useContext(QueryClientContext) ?? FALLBACK_CLIENT;
  const { data } = useQuery(
    {
      queryKey: queryKeys.tripItems.dayTravelTimes(tripId, keys),
      queryFn: () => dayTravelTimeService.getTravelTimes(tripId as number, Array.from(wanted.unique.values())),
      enabled: tripId != null && keys.length > 0,
      // Real routes keep for a day; a fallback estimate is retried soon.
      staleTime: (query: { state: { data: TravelEstimate[] | undefined } }) =>
        query.state.data?.some((result) => result.source === 'estimate') ? ESTIMATE_STALE_MS : DAY_MS,
      gcTime: DAY_MS,
      retry: false,
      throwOnError: false,
      refetchOnWindowFocus: false,
    },
    client
  );

  return useMemo(() => {
    const byAfterKey = new Map<string, TravelEstimate>();
    if (!data || data.length !== keys.length) return byAfterKey;
    keys.forEach((key, index) => {
      (wanted.seen.get(key) ?? []).forEach(({ afterKey }) => byAfterKey.set(afterKey, data[index]));
    });
    return byAfterKey;
    // `keys` is derived from `wanted`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, wanted]);
}
