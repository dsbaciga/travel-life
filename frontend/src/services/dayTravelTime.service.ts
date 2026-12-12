import axios from '../lib/axios';
import type { TravelEstimate } from '../utils/dayGaps';

interface LatLng {
  latitude: number;
  longitude: number;
}

export const dayTravelTimeService = {
  /** Travel time for each coordinate pair, in order (the server accepts at most 20). */
  async getTravelTimes(tripId: number, pairs: Array<{ from: LatLng; to: LatLng }>): Promise<TravelEstimate[]> {
    const response = await axios.post<{ results: TravelEstimate[] }>(`/trips/${tripId}/travel-times`, { pairs });
    return response.data.results;
  },
};
