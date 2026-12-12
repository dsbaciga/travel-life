import type { PublicTrip } from '../services/share.service';
import { buildTripStory, type BuildStoryInput, type StoryPhoto, type TripStoryModel } from './tripStory';

/**
 * Maps the public share payload into the story builder.
 *
 * Privacy: this reads only fields the payload already carries (titles, journal text, starred and
 * other photos' thumbnails, place names and coordinates, activity times). It adds no costs,
 * booking references, GPS tracks or companions, and it leaves out the meals section because the
 * payload has no ratings to pick the best ones by.
 */
export function publicPhotos(trip: PublicTrip): StoryPhoto[] {
  return trip.photos.map((photo) => ({
    id: photo.id,
    caption: photo.caption,
    takenAt: photo.takenAt,
    starred: photo.isFavorite,
    source: 'local',
    thumbnailPath: photo.thumbnailUrl,
    fullPath: photo.url,
  }));
}

export function buildPublicTripStory(
  trip: PublicTrip,
  resolveTz: BuildStoryInput['resolveTz']
): TripStoryModel {
  // Activities name their place; the payload's place list supplies where it is.
  const placeByName = new Map(trip.locations.map((l) => [l.name, l]));
  return buildTripStory({
    title: trip.title,
    description: trip.description,
    startDate: trip.startDate,
    endDate: trip.endDate,
    tripTimezone: trip.timezone,
    resolveTz,
    journal: trip.journalEntries.map((e) => ({
      id: e.id,
      title: e.title,
      content: e.content,
      date: e.date,
      entryType: e.entryType,
    })),
    photos: publicPhotos(trip),
    activities: trip.activities.map((a) => {
      const location = a.locationName ? placeByName.get(a.locationName) : undefined;
      const mappable = !!location && !location.excludeFromMap;
      return {
        id: a.id,
        name: a.name,
        startIso: a.startTime,
        timezone: a.timezone,
        place: a.locationName
          ? {
              key: `loc-${location?.id ?? a.locationName}`,
              name: a.locationName,
              latitude: mappable ? (location?.latitude ?? null) : null,
              longitude: mappable ? (location?.longitude ?? null) : null,
            }
          : null,
      };
    }),
    meals: [],
  });
}
