import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import photoService from '../../services/photo.service';
import type { Photo } from '../../types/photo';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { dayKeyInTimezone } from '../../utils/timezone';
import { buildReplayKeyframes } from '../../utils/routeReplay';

interface UseChronicleReplayOptions {
  tripId: number;
  tripTimezone: string;
  totalPhotosCount: number;
  replayOpen: boolean;
  days: string[];
  allDayBlocks: Map<string, ChronicleBlock[]>;
  getDayLabel: (day: string) => string;
}

export function useChronicleReplay({
  tripId,
  tripTimezone,
  totalPhotosCount,
  replayOpen,
  days,
  allDayBlocks,
  getDayLabel,
}: UseChronicleReplayOptions) {
  // Every photo of the trip, a page at a time (the backend allows up to 1000 per request), so a
  // day late in a big trip gets its cover too. Only fetched while the replay is open.
  const { data: replayPhotos, isPending: replayPhotosPending } = useQuery({
    queryKey: ['replay-photos', tripId],
    queryFn: async () => {
      const all: Photo[] = [];
      const take = 1000;
      let skip = 0;
      let hasMore = true;
      while (hasMore) {
        const page = await photoService.getPhotosByTrip(tripId, {
          skip,
          take,
          sortBy: 'date',
          sortOrder: 'asc',
        });
        all.push(...page.photos);
        hasMore = page.hasMore && page.photos.length > 0;
        skip += take;
      }
      return all;
    },
    enabled: replayOpen && totalPhotosCount > 0,
    staleTime: 5 * 60_000,
    // The photos shape the replay's keyframes: a refetch mid-play would restart it.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // The replay waits for its photos (or for their request to fail) before it mounts, so photos
  // arriving late never restart a replay that is already playing.
  const replayPhotosReady = totalPhotosCount === 0 || !replayPhotosPending;

  const photosByDay = useMemo(() => {
    const map = new Map<string, string>();
    const favoriteDays = new Set<string>();
    for (const photo of replayPhotos ?? []) {
      if (!photo.takenAt) continue;
      const day = dayKeyInTimezone(photo.takenAt, tripTimezone);
      if (!day) continue;
      const url =
        photo.thumbnailPath ||
        (photo.source === 'immich' && photo.immichAssetId
          ? `/api/immich/assets/${photo.immichAssetId}/thumbnail`
          : photo.localPath);
      if (!url) continue;
      if (!map.has(day) || (photo.isFavorite && !favoriteDays.has(day))) {
        map.set(day, url);
        if (photo.isFavorite) favoriteDays.add(day);
      }
    }
    return map;
  }, [replayPhotos, tripTimezone]);

  const replayKeyframes = useMemo(
    () => buildReplayKeyframes({ days, blocksByDay: allDayBlocks, getDayLabel, photosByDay }),
    [days, allDayBlocks, getDayLabel, photosByDay]
  );

  return {
    replayPhotosReady,
    replayKeyframes,
  };
}
