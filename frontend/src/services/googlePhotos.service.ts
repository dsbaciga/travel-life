import axios from '../lib/axios';
import type {
  GooglePickedMediaItemsResponse,
  GooglePhotosImportResult,
  GooglePickerSession,
} from '../types/googlePhotos';

class GooglePhotosService {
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
