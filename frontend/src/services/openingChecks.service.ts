import axios from '../lib/axios';
import type { OpeningChecksResponse } from '../types/openingCheck';

class OpeningChecksService {
  /** Whether each planned activity falls inside its place's opening hours. */
  async getTripOpeningChecks(tripId: number): Promise<OpeningChecksResponse> {
    const response = await axios.get<OpeningChecksResponse>(`/trips/${tripId}/opening-checks`);
    return response.data;
  }
}

export default new OpeningChecksService();
