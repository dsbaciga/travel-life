import prisma from '../config/database';
import type { LibrarySummary } from '../types/library.types';
import { TripStatus } from '../types/trip.types';
import { getUserTimezone, resolveTimezone } from './_shared/timezoneResolution';
import { todayKeyInTimezone } from './_shared/tripListOrder';

const RECENT_PHOTO_COUNT = 12;
const RECENT_PLACE_COUNT = 8;

class LibraryService {
  /** Counts, the next trip, and the newest photos and places for the Library page. */
  async getSummary(userId: number): Promise<LibrarySummary> {
    const todayKey = todayKeyInTimezone(resolveTimezone(await getUserTimezone(userId)));

    // The same filter as `locationService.getAllVisitedLocations`.
    const visitedPlaces = {
      trip: { userId, status: TripStatus.COMPLETED },
      latitude: { not: null },
      longitude: { not: null },
    };

    const [
      placesVisited,
      albums,
      meals,
      completedTrips,
      checklists,
      checklistItems,
      checklistItemsDone,
      companions,
      tripSeries,
      nextTrip,
      photos,
      places,
    ] = await Promise.all([
      prisma.location.count({ where: visitedPlaces }),
      prisma.photoAlbum.count({ where: { trip: { userId } } }),
      // The food log search also covers trips shared with the user.
      prisma.foodLogEntry.count({
        where: {
          trip: {
            status: { not: TripStatus.CANCELLED },
            OR: [{ userId }, { collaborators: { some: { userId } } }],
          },
        },
      }),
      prisma.trip.count({ where: { userId, status: TripStatus.COMPLETED } }),
      prisma.checklist.count({ where: { userId } }),
      prisma.checklistItem.count({ where: { checklist: { userId } } }),
      prisma.checklistItem.count({ where: { checklist: { userId }, isChecked: true } }),
      prisma.travelCompanion.count({ where: { userId } }),
      prisma.tripSeries.count({ where: { userId } }),
      prisma.trip.findFirst({
        where: {
          userId,
          status: { in: [TripStatus.PLANNING, TripStatus.PLANNED] },
          startDate: { gt: new Date(`${todayKey}T00:00:00.000Z`) },
        },
        orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
        select: { id: true, title: true, startDate: true },
      }),
      prisma.photo.findMany({
        where: {
          trip: { userId, status: { notIn: [TripStatus.DREAM, TripStatus.CANCELLED] } },
          takenAt: { not: null },
        },
        orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
        take: RECENT_PHOTO_COUNT,
        select: {
          id: true,
          tripId: true,
          source: true,
          thumbnailPath: true,
          localPath: true,
          caption: true,
          takenAt: true,
          trip: { select: { title: true } },
        },
      }),
      prisma.location.findMany({
        where: visitedPlaces,
        orderBy: [
          { trip: { startDate: { sort: 'desc', nulls: 'last' } } },
          { visitDatetime: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
        take: RECENT_PLACE_COUNT,
        select: { id: true, name: true, city: true, tripId: true, trip: { select: { title: true } } },
      }),
    ]);

    return {
      counts: {
        placesVisited,
        albums,
        meals,
        completedTrips,
        checklists,
        checklistItems,
        checklistItemsDone,
        companions,
        tripSeries,
      },
      nextTrip: nextTrip?.startDate
        ? { id: nextTrip.id, title: nextTrip.title, startDate: nextTrip.startDate.toISOString() }
        : null,
      recentPhotos: photos.map(({ trip, takenAt, ...photo }) => ({
        ...photo,
        tripTitle: trip.title,
        takenAt: takenAt ? takenAt.toISOString() : null,
      })),
      recentPlaces: places.map(({ trip, ...place }) => ({ ...place, tripTitle: trip.title })),
    };
  }
}

export const libraryService = new LibraryService();
export default libraryService;
