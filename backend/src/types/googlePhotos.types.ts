import { z } from 'zod';
import { optionalStringWithMax } from '../validation/zodHelpers';

export const updateGooglePhotosSettingsSchema = z.object({
  clientId: z.string().trim().max(500).nullable().optional(),
  clientSecret: z.string().trim().max(500).nullable().optional(),
});

export type UpdateGooglePhotosSettingsInput = z.infer<typeof updateGooglePhotosSettingsSchema>;

export const importGooglePhotosSchema = z.object({
  tripId: z.coerce.number().int().positive(),
  sessionId: z.string().trim().min(1).max(255),
  mediaItemIds: z.array(z.string().trim().min(1).max(255)).max(200).optional(),
  locationId: z.coerce.number().int().positive().nullable().optional(),
  caption: optionalStringWithMax(2000),
});

export type ImportGooglePhotosInput = z.infer<typeof importGooglePhotosSchema>;

export interface GooglePhotosSettingsStatus {
  clientId: string | null;
  clientSecretSet: boolean;
  configured: boolean;
  connected: boolean;
  redirectUri: string;
}

export interface GooglePickerPollingConfig {
  pollInterval: string;
  timeoutIn: string;
}

export interface GooglePickerSession {
  id: string;
  pickerUri: string;
  pollingConfig?: GooglePickerPollingConfig;
  expireTime?: string;
  mediaItemsSet?: boolean;
}

export interface GooglePickedMediaItem {
  id: string;
  createTime?: string;
  type: 'PHOTO' | 'VIDEO' | 'TYPE_UNSPECIFIED';
  mediaFile: {
    baseUrl: string;
    mimeType: string;
    filename: string;
    mediaFileMetadata?: {
      width?: number;
      height?: number;
      cameraMake?: string;
      cameraModel?: string;
    };
  };
}

export interface GooglePickedMediaItemsResponse {
  mediaItems: GooglePickedMediaItem[];
  nextPageToken?: string;
}
