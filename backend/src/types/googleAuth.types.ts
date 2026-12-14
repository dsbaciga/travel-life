import { z } from 'zod';

export const GOOGLE_SCOPES = {
  photos: 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
  drive: 'https://www.googleapis.com/auth/drive.file',
} as const;

export const GOOGLE_OAUTH_FEATURES = ['photos', 'drive'] as const;
export type GoogleOAuthFeature = (typeof GOOGLE_OAUTH_FEATURES)[number];

/** The Settings tab the user starts from and returns to. */
export const GOOGLE_AUTH_RETURN_TABS = ['integrations', 'backup'] as const;
export type GoogleAuthReturnTab = (typeof GOOGLE_AUTH_RETURN_TABS)[number];

export const updateGoogleAuthSettingsSchema = z.object({
  clientId: z.string().trim().max(500).nullable().optional(),
  clientSecret: z.string().trim().max(500).nullable().optional(),
});

export type UpdateGoogleAuthSettingsInput = z.infer<typeof updateGoogleAuthSettingsSchema>;

export const googleAuthUrlSchema = z.object({
  features: z
    .array(z.enum(GOOGLE_OAUTH_FEATURES))
    .min(1)
    .max(GOOGLE_OAUTH_FEATURES.length)
    .refine((features) => new Set(features).size === features.length, 'Each feature can be listed once.'),
  returnTo: z.enum(GOOGLE_AUTH_RETURN_TABS).default('integrations'),
});

export type GoogleAuthUrlInput = z.infer<typeof googleAuthUrlSchema>;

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

/** Why the OAuth callback sent the user back with an error, or what is missing from the new connection. */
export type GoogleAuthCallbackReason =
  | 'access_denied'
  | 'auth_failed'
  | 'missing_params'
  | 'server_error'
  | 'scope_not_granted'
  | 'scope_partial'
  | 'drive_dropped'
  | 'photos_dropped';
