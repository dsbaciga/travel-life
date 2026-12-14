import axios from '../lib/axios';
import type {
  GoogleAuthReturnTo,
  GoogleAuthSettings,
  GoogleOAuthFeature,
  UpdateGoogleAuthSettingsInput,
} from '../types/googleAuth';

class GoogleAuthService {
  async getSettings(): Promise<GoogleAuthSettings> {
    const response = await axios.get<GoogleAuthSettings>('/google-auth/settings');
    return response.data;
  }

  async updateSettings(data: UpdateGoogleAuthSettingsInput): Promise<GoogleAuthSettings> {
    const response = await axios.put<GoogleAuthSettings>('/google-auth/settings', data);
    return response.data;
  }

  async getAuthUrl(
    features: GoogleOAuthFeature[],
    returnTo: GoogleAuthReturnTo = 'integrations'
  ): Promise<{ url: string }> {
    const response = await axios.post<{ url: string }>('/google-auth/url', { features, returnTo });
    return response.data;
  }

  async disconnect(): Promise<GoogleAuthSettings> {
    const response = await axios.post<GoogleAuthSettings>('/google-auth/disconnect');
    return response.data;
  }
}

export const googleAuthService = new GoogleAuthService();
export default googleAuthService;
