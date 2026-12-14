import { Request, Response } from 'express';
import { pipeline } from 'stream';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId as requireAuth } from '../auth/controllerHelpers';
import logger from '../config/logger';
import googleDriveService from '../services/googleDrive.service';
import { RestoreOptionsSchema } from '../types/backup.types';
import {
  listGoogleDriveBackupsQuerySchema,
  updateGoogleDriveSettingsSchema,
} from '../types/googleDrive.types';

const FILE_ID_PARAM = (req: Request) => String(req.params.fileId ?? '');

export const googleDriveController = {
  getSettings: asyncHandler(async (req: Request, res: Response) => {
    const settings = await googleDriveService.getSettings(requireAuth(req));
    res.json({ status: 'success', data: settings });
  }),

  updateSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const data = updateGoogleDriveSettingsSchema.parse(req.body);
    const settings = await googleDriveService.updateSettings(userId, data);
    res.json({ status: 'success', data: settings });
  }),

  listBackups: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const { pageToken } = listGoogleDriveBackupsQuerySchema.parse(req.query);
    const result = await googleDriveService.listBackups(userId, pageToken);
    res.json({ status: 'success', data: result });
  }),

  createBackup: asyncHandler(async (req: Request, res: Response) => {
    const backup = await googleDriveService.runBackup(requireAuth(req), 'manual');
    res.status(201).json({ status: 'success', data: backup });
  }),

  downloadBackup: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const { stream, fileName } = await googleDriveService.downloadBackup(userId, FILE_ID_PARAM(req));
    // A file download, not an API response: the raw backup, like /api/backup/create.
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    pipeline(stream, res, (error) => {
      if (error) {
        logger.warn(`[GoogleDrive] Download to the browser stopped: ${error.name}`);
      }
    });
  }),

  restoreBackup: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const options = RestoreOptionsSchema.parse(req.body?.options || {});
    const result = await googleDriveService.restoreBackupFromDrive(userId, FILE_ID_PARAM(req), options);
    res.json({ status: 'success', data: { message: result.message, stats: result.stats } });
  }),

  deleteBackup: asyncHandler(async (req: Request, res: Response) => {
    await googleDriveService.trashBackup(requireAuth(req), FILE_ID_PARAM(req));
    res.json({ status: 'success', data: { trashed: true } });
  }),
};

export default googleDriveController;
