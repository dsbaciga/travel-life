export interface GooglePhotosSettingsStatus {
  clientId: string | null;
  clientSecretSet: boolean;
  configured: boolean;
  connected: boolean;
  redirectUri: string;
}

export interface GooglePickerSession {
  id: string;
  pickerUri: string;
  pollingConfig?: {
    pollInterval?: string;
    timeoutIn?: string;
  };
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
    };
  };
}

export interface GooglePickedMediaItemsResponse {
  mediaItems: GooglePickedMediaItem[];
  nextPageToken?: string;
}

export interface GooglePhotosImportResult {
  imported: Array<{ id: number }>;
  skippedDuplicates: number;
  failed: Array<{ id: string; filename: string; reason: string }>;
}
