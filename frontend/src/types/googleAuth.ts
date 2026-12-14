export type GoogleOAuthFeature = 'photos' | 'drive';

/** The Settings tab the Google sign-in returns to. */
export type GoogleAuthReturnTo = 'integrations' | 'backup';

export interface GoogleAuthSettings {
  clientId: string | null;
  clientSecretSet: boolean;
  configured: boolean;
  redirectUri: string;
  accountEmail: string | null;
  features: {
    photos: { connected: boolean };
    drive: { connected: boolean; authExpired: boolean };
  };
}

export interface UpdateGoogleAuthSettingsInput {
  clientId?: string | null;
  clientSecret?: string | null;
}
