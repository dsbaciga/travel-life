import type { MemoryPhoto } from './memories.types';

/** A place on a completed trip, for the Library's "Latest places" list. */
export interface LibraryPlace {
  id: number;
  name: string;
  city: string | null;
  tripId: number;
  tripTitle: string;
}

/**
 * What the Library page shows before a collection is opened. Each count follows the rule of the
 * page it links to, so the number does not change when the page opens.
 */
export interface LibrarySummary {
  counts: {
    placesVisited: number;
    albums: number;
    meals: number;
    completedTrips: number;
    checklists: number;
    checklistItems: number;
    checklistItemsDone: number;
    companions: number;
    tripSeries: number;
  };
  /** The next trip that has not started yet. `startDate` is a calendar date (UTC midnight). */
  nextTrip: { id: number; title: string; startDate: string } | null;
  recentPhotos: MemoryPhoto[];
  recentPlaces: LibraryPlace[];
}
