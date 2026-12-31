import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import tripService from '../services/trip.service';
import photoService from '../services/photo.service';
import { useTripAgendaData } from '../hooks/useTripAgendaData';
import { useTripEditAccess } from '../hooks/useTripEditAccess';
import { useTripCoverPhotoUrl } from '../hooks/useTripCoverPhotoUrl';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import foodLogService from '../services/foodLog.service';
import { queryKeys } from '../lib/queryKeys';
import StoryView from '../components/story/StoryView';
import StoryPrompts from '../components/story/StoryPrompts';
import TripIntroEditor from '../components/story/TripIntroEditor';
import { useStoryPhotoSrc } from '../components/story/useStoryPhotoSrc';
import LoadingSpinner from '../components/LoadingSpinner';
import Icon from '../components/ui/Icon';
import { buildTripDayUrl, buildTripViewUrl } from '../utils/tripLinks';
import { buildTripStory, pickIntroEntry, type StoryPhoto } from '../utils/tripStory';
import type { Photo } from '../types/photo';

const PAGE_SIZE = 500;
const MAX_PAGES = 6;

async function fetchAllTripPhotos(tripId: number): Promise<Photo[]> {
  const all: Photo[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await photoService.getPhotosByTrip(tripId, {
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE,
      sortBy: 'date',
      sortOrder: 'asc',
    });
    all.push(...result.photos);
    if (!result.hasMore) break;
  }
  return all;
}

const toStoryPhoto = (photo: Photo): StoryPhoto => ({
  id: photo.id,
  caption: photo.caption,
  takenAt: photo.takenAt,
  starred: !!photo.isFavorite,
  source: photo.source,
  thumbnailPath: photo.thumbnailPath,
  fullPath: photo.localPath,
});

/** The trip story for signed-in members (`/trips/:id/story`). */
export default function TripStoryPage() {
  const { id } = useParams();
  const tripId = parseInt(id ?? '', 10);
  const valid = Number.isFinite(tripId) && tripId > 0;
  const resolveTz = useTimezoneResolver();
  const { canEdit } = useTripEditAccess(valid ? tripId : undefined);

  const tripQuery = useQuery({
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: () => tripService.getTripById(tripId),
    enabled: valid,
  });
  const photosQuery = useQuery({
    queryKey: queryKeys.trips.storyPhotos(tripId),
    queryFn: () => fetchAllTripPhotos(tripId),
    enabled: valid,
  });
  const foodQuery = useQuery({
    queryKey: queryKeys.tripItems.foodLog(tripId),
    queryFn: () => foodLogService.getEntriesByTrip(tripId),
    enabled: valid,
  });
  const data = useTripAgendaData(valid ? tripId : null);

  const trip = tripQuery.data;
  const photos = useMemo(
    () => (photosQuery.data ?? []).filter((p) => p.mediaType === 'image').map(toStoryPhoto),
    [photosQuery.data]
  );
  // The place's own record carries the "hide from maps" flag (an activity's embedded place may not).
  const hiddenPlaceIds = useMemo(
    () => new Set(data.locations.filter((l) => l.excludeFromMap).map((l) => l.id)),
    [data.locations]
  );
  const introEntry = useMemo(() => pickIntroEntry(data.journalEntries), [data.journalEntries]);

  const model = useMemo(() => {
    if (!trip) return null;
    return buildTripStory({
      title: trip.title,
      description: trip.description,
      startDate: trip.startDate,
      endDate: trip.endDate,
      tripTimezone: trip.timezone,
      resolveTz,
      journal: data.journalEntries.map((e) => ({
        id: e.id,
        title: e.title,
        content: e.content,
        date: e.date,
        entryType: e.entryType,
      })),
      photos,
      activities: data.activities.map((a) => ({
        id: a.id,
        name: a.name,
        startIso: a.startTime,
        timezone: a.timezone,
        place:
          a.location && a.location.name
            ? {
                key: `loc-${a.location.id}`,
                name: a.location.name,
                // A place hidden from maps keeps its name in the story but gets no pin.
                latitude:
                  a.location.latitude === null || hiddenPlaceIds.has(a.location.id)
                    ? null
                    : Number(a.location.latitude),
                longitude:
                  a.location.longitude === null || hiddenPlaceIds.has(a.location.id)
                    ? null
                    : Number(a.location.longitude),
              }
            : null,
      })),
      meals: (foodQuery.data ?? []).map((m) => ({
        id: m.id,
        restaurantName: m.restaurantName,
        dish: m.dish,
        date: m.date,
        activityId: m.activityId,
        rating: m.rating,
        orderAgain: m.orderAgain,
      })),
    });
  }, [trip, resolveTz, data.journalEntries, data.activities, hiddenPlaceIds, photos, foodQuery.data]);

  const coverUrl = useTripCoverPhotoUrl(
    trip ?? { coverPhoto: null, coverImagePath: null, coverImageThumbnailPath: null }
  );
  const starredCover = useMemo(() => photos.find((p) => p.starred) ?? null, [photos]);
  const getSrc = useStoryPhotoSrc(starredCover ? [starredCover] : []);
  const coverSrc = coverUrl ?? (starredCover ? getSrc(starredCover, 'large') : null);

  if (!valid || tripQuery.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-slate dark:text-dusk-400">
        We can&apos;t find that trip. It may have been deleted.
        <div className="mt-3">
          <Link to="/trips" className="btn-link-sm">
            Back to your trips
          </Link>
        </div>
      </div>
    );
  }
  if (!trip || !model) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner label="Loading your trip story…" />
      </div>
    );
  }

  return (
    <StoryView
      model={model}
      coverSrc={coverSrc}
      topBar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={buildTripDayUrl(tripId, null)} className="btn-link-sm">
            <Icon name="back" size={16} />
            Back to the trip
          </Link>
          <button type="button" onClick={() => window.print()} className="btn-ghost-sm">
            <Icon name="print" size={16} />
            Print
          </button>
          {photosQuery.isError && (
            <div role="alert" className="basis-full rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 print:hidden dark:border-red-400/30 dark:bg-red-900/20 dark:text-red-100">
              Couldn&apos;t load the photos for this story.{' '}
              <button type="button" onClick={() => void photosQuery.refetch()} className="focus-ring rounded font-semibold underline">
                Try again
              </button>
            </div>
          )}
        </div>
      }
      introSlot={canEdit ? <TripIntroEditor tripId={tripId} existing={introEntry} /> : undefined}
      promptsSlot={
        canEdit ? (
          <StoryPrompts
            model={model}
            dayUrl={(day) => buildTripDayUrl(tripId, day)}
            photosUrl={buildTripViewUrl(tripId, 'photos')}
            photosUnavailable={photosQuery.isError}
          />
        ) : null
      }
      renderDayAction={
        canEdit
          ? (day) =>
              day.journal.length === 0 ? (
                <Link to={buildTripDayUrl(tripId, day.key)} className="btn-link-sm print:hidden">
                  Write this day
                  <Icon name="chevronRight" size={16} />
                </Link>
              ) : null
          : undefined
      }
    />
  );
}
