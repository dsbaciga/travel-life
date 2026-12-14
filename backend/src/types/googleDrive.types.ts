import { z } from 'zod';

export const GOOGLE_DRIVE_BACKUP_FREQUENCIES = ['daily', 'weekly'] as const;
export type GoogleDriveBackupFrequency = (typeof GOOGLE_DRIVE_BACKUP_FREQUENCIES)[number];

export type GoogleDriveBackupKind = 'manual' | 'scheduled';
export type GoogleDriveBackupStatus = 'success' | 'failed' | 'auth_expired';

// These columns cannot be null, so the update fields are optional only.
export const updateGoogleDriveSettingsSchema = z.object({
  folderName: z.string().trim().min(1).max(255).optional(),
  autoBackupEnabled: z.boolean().optional(),
  frequency: z.enum(GOOGLE_DRIVE_BACKUP_FREQUENCIES).optional(),
  hour: z.number().int().min(0).max(23).optional(),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  retentionCount: z.number().int().min(1).max(100).optional(),
});

export type UpdateGoogleDriveSettingsInput = z.infer<typeof updateGoogleDriveSettingsSchema>;

export const listGoogleDriveBackupsQuerySchema = z.object({
  pageToken: z.string().min(1).max(2048).optional(),
});

export interface GoogleDriveSettings {
  configured: boolean;
  connected: boolean;
  authExpired: boolean;
  accountEmail: string | null;
  folder: { id: string | null; name: string; webViewLink: string | null };
  autoBackupEnabled: boolean;
  frequency: GoogleDriveBackupFrequency;
  hour: number;
  dayOfWeek: number;
  retentionCount: number;
  timezone: string;
  lastBackupAt: string | null;
  lastBackupStatus: GoogleDriveBackupStatus | null;
  lastBackupError: string | null;
}

export interface GoogleDriveBackup {
  id: string;
  name: string;
  size: number | null;
  createdTime: string;
  webViewLink: string | null;
  kind: GoogleDriveBackupKind;
  backupVersion: string | null;
  tripCount: number | null;
}
