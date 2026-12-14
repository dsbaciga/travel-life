import { Request, Response } from 'express';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId as requireAuth } from '../auth/controllerHelpers';
import { AppError } from '../errors/errors';
import googlePhotosService from '../services/googlePhotos.service';
import { importGooglePhotosSchema } from '../types/googlePhotos.types';

export const googlePhotosController = {
  createPickerSession: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const session = await googlePhotosService.createPickerSession(userId);
    res.status(201).json({ status: 'success', data: session });
  }),

  getPickerSession: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId) {
      throw new AppError('Session ID is required.', 400);
    }
    const session = await googlePhotosService.getPickerSession(userId, sessionId);
    res.json({ status: 'success', data: session });
  }),

  deletePickerSession: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId) {
      throw new AppError('Session ID is required.', 400);
    }
    await googlePhotosService.deletePickerSession(userId, sessionId);
    res.json({ status: 'success', data: { deleted: true } });
  }),

  listPickedItems: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId) {
      throw new AppError('Session ID is required.', 400);
    }
    const pageToken = typeof req.query.pageToken === 'string' ? req.query.pageToken : undefined;
    const result = await googlePhotosService.listPickedMediaItems(userId, sessionId, pageToken);
    res.json({ status: 'success', data: result });
  }),

  getPreviewThumbnail: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const baseUrl = typeof req.query.baseUrl === 'string' ? req.query.baseUrl : '';
    if (!baseUrl) {
      throw new AppError('baseUrl query parameter is required.', 400);
    }
    const { data, contentType } = await googlePhotosService.getPreviewThumbnail(userId, baseUrl);
    res.setHeader('Content-Type', contentType);
    // Private image served with the sign-in cookie: same-site (not helmet's cross-origin) keeps
    // other sites from embedding it, while localhost:3000/5173 -> :5000 still loads.
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(data);
  }),

  importPhotos: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const input = importGooglePhotosSchema.parse(req.body);
    const result = await googlePhotosService.importPickedPhotosToTrip(userId, input);
    res.status(201).json({ status: 'success', data: result });
  }),
};

export default googlePhotosController;
