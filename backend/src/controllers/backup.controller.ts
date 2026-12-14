import { Request, Response } from 'express';
import backupService from '../services/backup.service';
import { signBackup, verifyAndParseBackup } from '../services/backupIntegrity.service';
import restoreService from '../services/restore.service';
import { withBackupLock } from '../services/_shared/backupLock';
import { RestoreOptionsSchema } from '../types/backup.types';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId } from '../auth/controllerHelpers';

/**
 * Create and download a backup of all user data
 */
export const createBackup = asyncHandler(async (req: Request, res: Response) => {
  const userId = requireUserId(req);

  // Create backup
  const backupData = await backupService.createBackup(userId);

  // Attach the HMAC-SHA256 integrity signature
  const backupWithIntegrity = signBackup(backupData);

  // Set headers for file download
  const filename = `travel-life-backup-${new Date().toISOString().split('T')[0]}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  // Send raw backup data (this is a file download, not an API response)
  // The frontend saves this directly and re-uploads it for restore
  res.json(backupWithIntegrity);
});

/**
 * Restore user data from a backup file
 */
export const restoreFromBackup = asyncHandler(async (req: Request, res: Response) => {
  const userId = requireUserId(req);

  const rawBackupData = req.body.backupData;

  // Signature check and schema validation; throws a 400 for a file that fails either.
  const backupData = verifyAndParseBackup(rawBackupData, userId);

  // Parse options
  const options = RestoreOptionsSchema.parse(req.body.options || {});

  // Restore data
  const result = await withBackupLock(userId, () =>
    restoreService.restoreFromBackup(userId, backupData, options)
  );

  res.json({
    status: 'success',
    data: {
      message: result.message,
      stats: result.stats,
    },
  });
});

/**
 * Get backup information/metadata
 */
export const getBackupInfo = asyncHandler(async (_req: Request, res: Response) => {
  // For now, just return basic info
  // In the future, we could store backup metadata in the database
  res.json({
    status: 'success',
    data: {
      version: '1.0.0',
      supportedFormats: ['json'],
    },
  });
});

export default {
  createBackup,
  restoreFromBackup,
  getBackupInfo,
};
