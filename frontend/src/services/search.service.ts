import axios from '../lib/axios';

export type SearchResultType =
  | 'trip'
  | 'location'
  | 'photo'
  | 'journal'
  | 'trip-series'
  | 'activity'
  | 'transportation'
  | 'lodging'
  | 'custom'
  | 'food'
  | 'expense';

export interface SearchResult {
  id: number;
  type: SearchResultType;
  /** Set for everything that lives inside a trip. */
  tripId?: number;
  tripTitle?: string;
  title: string;
  subtitle?: string;
  url: string;
  thumbnail?: string;
  date?: string;
}

export interface GlobalSearchResponse {
  results: SearchResult[];
  total: number;
}




class SearchService {
  /**
   * @param signal Optional AbortSignal so callers can cancel a superseded
   *               search instead of letting a stale response land.
   */
  async globalSearch(
    query: string,
    type: string = 'all',
    signal?: AbortSignal,
    /** The palette shows every type, so it asks for more than the API's default of 20. */
    limit?: number
  ): Promise<GlobalSearchResponse> {
    const response = await axios.get('/search', {
      params: { q: query, type, ...(limit ? { limit } : {}) },
      // Only set the key when a signal is supplied, so callers that pass none
      // send exactly the request shape they always did.
      ...(signal ? { signal } : {}),
    });
    return response.data;
  }
}

export default new SearchService();
