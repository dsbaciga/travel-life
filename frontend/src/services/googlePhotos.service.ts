import axios from '../lib/axios';
import type {
  GooglePickedMediaItemsResponse,
  GooglePhotosImportResult,
  GooglePhotosSettingsStatus,
  GooglePickerSession,
} from '../types/googlePhotos';

class GooglePhotosService {
  async getSettings(): Promise<GooglePhotosSettingsStatus> {
    const response = await axios.get<GooglePhotosSettingsStatus>('/google-photos/settings');
    return response.data;
  }

  async updateSettings(data: {
    clientId?: string | null;
    clientSecret?: string | null;
  }): Promise<GooglePhotosSettingsStatus> {
    const response = await axios.put<GooglePhotosSettingsStatus>('/google-photos/settings', data);
    return response.data;
  }

  async getAuthUrl(): Promise<{ url: string }> {
    const response = await axios.post<{ url: string }>('/google-photos/auth/url');
    return response.data;
  }

  async disconnect(): Promise<GooglePhotosSettingsStatus> {
    const response = await axios.post<GooglePhotosSettingsStatus>('/google-photos/auth/disconnect');
    return response.data;
  }

  async createPickerSession(): Promise<GooglePickerSession> {
    const response = await axios.post<GooglePickerSession>('/google-photos/picker/session');
    return response.data;
  }

  async getPickerSession(sessionId: string): Promise<GooglePickerSession> {
    const response = await axios.get<GooglePickerSession>(
      `/google-photos/picker/session/${encodeURIComponent(sessionId)}`
    );
    return response.data;
  }

  async deletePickerSession(sessionId: string): Promise<void> {
    await axios.delete(`/google-photos/picker/session/${encodeURIComponent(sessionId)}`);
  }

  async listPickedItems(
    sessionId: string,
    pageToken?: string
  ): Promise<GooglePickedMediaItemsResponse> {
    const response = await axios.get<GooglePickedMediaItemsResponse>(
      `/google-photos/picker/session/${encodeURIComponent(sessionId)}/items`,
      { params: pageToken ? { pageToken } : undefined }
    );
    return response.data;
  }

  getPreviewThumbnailUrl(baseUrl: string): string {
    const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
    return `${apiBase}/google-photos/picker/preview?baseUrl=${encodeURIComponent(baseUrl)}`;
  }

  async importPhotos(data: {
    tripId: number;
    sessionId: string;
    mediaItemIds?: string[];
    locationId?: number | null;
    caption?: string | null;
  }): Promise<GooglePhotosImportResult> {
    const response = await axios.post<GooglePhotosImportResult>('/google-photos/import', data);
    return response.data;
  }
}

export const googlePhotosService = new GooglePhotosService();
export default googlePhotosService;
