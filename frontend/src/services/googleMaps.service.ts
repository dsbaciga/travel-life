import axios from '../lib/axios';
import type {
  GeocodingProviderType,
  GoogleMapType,
  GoogleMapsSettings,
  GoogleMapsTestResult,
  MapProvider,
  ResolvedGoogleMapsPlace,
  RoutingProviderType,
  TakeoutCommitResponse,
  TakeoutPreviewResponse,
} from '../types/googleMaps';

class GoogleMapsService {
  async getSettings(): Promise<GoogleMapsSettings> {
    const response = await axios.get<GoogleMapsSettings>('/google-maps/settings');
    return response.data;
  }

  async updateSettings(data: {
    apiKey?: string | null;
    mapProvider?: MapProvider;
    googleMapType?: GoogleMapType;
    geocodingProvider?: GeocodingProviderType;
    routingProvider?: RoutingProviderType;
  }): Promise<GoogleMapsSettings> {
    const response = await axios.put<GoogleMapsSettings>('/google-maps/settings', data);
    return response.data;
  }

  async clearKey(): Promise<GoogleMapsSettings> {
    const response = await axios.delete<GoogleMapsSettings>('/google-maps/settings/key');
    return response.data;
  }

  async testConnection(apiKey?: string): Promise<GoogleMapsTestResult> {
    const response = await axios.post<GoogleMapsTestResult>(
      '/google-maps/settings/test',
      apiKey ? { apiKey } : {}
    );
    return response.data;
  }

  /** Pass `tripId` to learn whether the place is already on that trip. */
  async resolveGoogleMapsUrl(url: string, tripId?: number): Promise<ResolvedGoogleMapsPlace> {
    const response = await axios.post<ResolvedGoogleMapsPlace>('/geocoding/resolve-google-url', {
      url,
      ...(tripId !== undefined ? { tripId } : {}),
    });
    return response.data;
  }

  async previewTakeout(tripId: number, file: File): Promise<TakeoutPreviewResponse> {
    const formData = new FormData();
    formData.append('tripId', String(tripId));
    formData.append('file', file);
    const response = await axios.post<TakeoutPreviewResponse>(
      '/google-maps/import/takeout/preview',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return response.data;
  }

  async commitTakeout(data: {
    tripId: number;
    resolveMissingCoordinates?: boolean;
    places: Array<{
      name: string;
      address?: string | null;
      countryCode?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      notes?: string | null;
      googleMapsUrl?: string | null;
      googlePlaceId?: string | null;
    }>;
  }): Promise<TakeoutCommitResponse> {
    const response = await axios.post<TakeoutCommitResponse>(
      '/google-maps/import/takeout/commit',
      data
    );
    return response.data;
  }
}

export const googleMapsService = new GoogleMapsService();
export default googleMapsService;
