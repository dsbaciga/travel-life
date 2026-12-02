import axios from '../lib/axios';
import type { TripCitiesResponse } from '../types/tripCities';

class TripCitiesService {
  /** A trip's places grouped by city, each with the items that point at it. */
  async getTripCities(tripId: number): Promise<TripCitiesResponse> {
    const response = await axios.get<TripCitiesResponse>(`/trips/${tripId}/cities`);
    return response.data;
  }
}

export default new TripCitiesService();
