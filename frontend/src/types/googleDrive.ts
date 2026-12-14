export type GoogleDriveBackupFrequency = 'daily' | 'weekly';

export interface GoogleDriveSettings {
  configured: boolean;
  connected: boolean;
  authExpired: boolean;
  accountEmail: string | null;
  folder: { id: string | null; name: string; webViewLink: string | null };
  autoBackupEnabled: boolean;
  frequency: GoogleDriveBackupFrequency;
  /** 0-23, in `timezone` */
  hour: number;
  /** 0 (Sunday) to 6 (Saturday), used when weekly */
  dayOfWeek: number;
  /** 1-100 automatic backups to keep */
  retentionCount: number;
  /** The zone the schedule runs in */
  timezone: string;
  lastBackupAt: string | null;
  lastBackupStatus: 'success' | 'failed' | 'auth_expired' | null;
  lastBackupError: string | null;
}

export interface UpdateGoogleDriveSettingsInput {
  folderName?: string;
  autoBackupEnabled?: boolean;
  frequency?: GoogleDriveBackupFrequency;
  hour?: number;
  dayOfWeek?: number;
  retentionCount?: number;
}

export interface GoogleDriveBackup {
  id: string;
  name: string;
  size: number | null;
  createdTime: string;
  webViewLink: string | null;
  kind: 'manual' | 'scheduled';
  backupVersion: string | null;
  tripCount: number | null;
}

export interface GoogleDriveBackupPage {
  backups: GoogleDriveBackup[];
  nextPageToken: string | null;
}
