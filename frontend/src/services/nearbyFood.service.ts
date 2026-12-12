import axios from '../lib/axios';
import type { NearbyFoodResponse } from '../types/nearbyFood';

export const nearbyFoodService = {
  /** Food and drink around a point, nearest first. Shares a per-user rate limit with the phone app. */
  async search(latitude: number, longitude: number, radiusMeters = 800, limit = 5): Promise<NearbyFoodResponse> {
    const response = await axios.get<NearbyFoodResponse>('/places/food', {
      params: { lat: latitude, lng: longitude, radius: radiusMeters, limit },
    });
    return response.data;
  },
};

export default nearbyFoodService;
