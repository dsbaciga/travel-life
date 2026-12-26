import axios from '../lib/axios';
import type { MemoryPhoto } from './memories.service';

export interface LibraryPlace {
  id: number;
  name: string;
  city: string | null;
  tripId: number;
  tripTitle: string;
}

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
  /** The next trip that has not started. `startDate` is a calendar date. */
  nextTrip: { id: number; title: string; startDate: string } | null;
  recentPhotos: MemoryPhoto[];
  recentPlaces: LibraryPlace[];
}

const libraryService = {
  /** Counts, the next trip, and the newest photos and places, in one request. */
  async getSummary(): Promise<LibrarySummary> {
    const response = await axios.get<LibrarySummary>('/library/summary');
    return response.data;
  },
};

export default libraryService;
