import axios from '../lib/axios';
import type { RecordedRoute, RouteVisits, TrackSummary } from '../types/tripTrack';

/** The signed-in user's own recorded route for a trip (the server never returns anyone else's). */
class TripTrackService {
  async getSummary(tripId: number, timezone?: string): Promise<TrackSummary> {
    const response = await axios.get<TrackSummary>(`/trips/${tripId}/tracks/summary`, { params: { timezone } });
    return response.data;
  }

  /** One day's route, or the whole trip's when `date` is omitted. */
  async getRoute(tripId: number, date?: string, timezone?: string): Promise<RecordedRoute> {
    const response = await axios.get<RecordedRoute>(`/trips/${tripId}/tracks/route`, {
      params: { date, timezone },
    });
    return response.data;
  }

  async getVisits(tripId: number, date: string, timezone?: string): Promise<RouteVisits> {
    const response = await axios.get<RouteVisits>(`/trips/${tripId}/tracks/visits`, {
      params: { date, timezone },
    });
    return response.data;
  }
}

export default new TripTrackService();
