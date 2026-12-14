import { Router } from 'express';
import googleDriveController from '../controllers/googleDrive.controller';
import { authenticate } from '../middleware/auth';
import { backupLimiter, externalApiLimiter } from '../middleware/rateLimit';

const router = Router();

router.use(authenticate);

/**
 * @openapi
 * /api/google-drive/settings:
 *   get:
 *     summary: Get Google Drive backup settings and status
 *     description: Connection status, folder, schedule, retention and the last backup result.
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Google Drive backup settings
 *       401:
 *         description: Unauthorized
 *   put:
 *     summary: Update Google Drive backup settings
 *     description: >
 *       Any of folderName, autoBackupEnabled, frequency, hour, dayOfWeek and retentionCount.
 *       Renaming the folder renames it in Drive too when Drive is connected. Turning automatic
 *       backups on needs Drive connected (409 otherwise).
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               folderName: { type: string, maxLength: 255 }
 *               autoBackupEnabled: { type: boolean }
 *               frequency: { type: string, enum: [daily, weekly] }
 *               hour: { type: integer, minimum: 0, maximum: 23 }
 *               dayOfWeek: { type: integer, minimum: 0, maximum: 6 }
 *               retentionCount: { type: integer, minimum: 1, maximum: 100 }
 *     responses:
 *       200:
 *         description: Updated settings
 *       400:
 *         description: Validation failed
 *       409:
 *         description: Google Drive is not connected
 */
router.get('/settings', googleDriveController.getSettings);
router.put('/settings', googleDriveController.updateSettings);

/**
 * @openapi
 * /api/google-drive/backups:
 *   get:
 *     summary: List Travel Life backups in Google Drive
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: pageToken
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: "{ backups, nextPageToken }"
 *       409:
 *         description: Google Drive is not connected
 *       502:
 *         description: Google Drive could not be reached
 *   post:
 *     summary: Back up to Google Drive now
 *     description: Creates a signed backup and uploads it to the Drive folder as a manual backup.
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: The uploaded backup
 *       409:
 *         description: Google Drive is not connected, or a backup or restore is already running
 *       413:
 *         description: Backup is over 100 MB
 *       503:
 *         description: Google Drive is busy
 *       507:
 *         description: Google Drive storage is full
 */
router.get('/backups', googleDriveController.listBackups);
router.post('/backups', backupLimiter, googleDriveController.createBackup);

/**
 * @openapi
 * /api/google-drive/backups/{fileId}/download:
 *   get:
 *     summary: Download a backup from Google Drive
 *     description: Streams the backup file as an attachment (no JSON envelope).
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: fileId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: The backup file
 *         content:
 *           application/json:
 *             schema: { type: string, format: binary }
 *       404:
 *         description: Backup not found in Google Drive
 */
router.get('/backups/:fileId/download', externalApiLimiter, googleDriveController.downloadBackup);

/**
 * @openapi
 * /api/google-drive/backups/{fileId}/restore:
 *   post:
 *     summary: Restore from a backup in Google Drive
 *     description: Downloads the backup, checks its integrity signature and schema, and restores it. Overwrites existing data unless clearExistingData is false.
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: fileId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               options:
 *                 type: object
 *                 properties:
 *                   clearExistingData: { type: boolean, default: true }
 *                   importPhotos: { type: boolean, default: true }
 *     responses:
 *       200:
 *         description: "{ message, stats }"
 *       400:
 *         description: Not a valid or verifiable backup
 *       404:
 *         description: Backup not found in Google Drive
 *       409:
 *         description: A backup or restore is already running
 */
router.post('/backups/:fileId/restore', backupLimiter, googleDriveController.restoreBackup);

/**
 * @openapi
 * /api/google-drive/backups/{fileId}:
 *   delete:
 *     summary: Move a backup to the Google Drive Trash
 *     description: The file stays recoverable from Drive's Trash for 30 days.
 *     tags: [Google Drive]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: fileId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: "{ trashed: true }"
 *       404:
 *         description: Backup not found in Google Drive
 */
router.delete('/backups/:fileId', googleDriveController.deleteBackup);

export default router;
