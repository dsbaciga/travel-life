import { Request, Response } from 'express';
import libraryService from '../services/library.service';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId } from '../auth/controllerHelpers';

export const libraryController = {
  getSummary: asyncHandler(async (req: Request, res: Response) => {
    const summary = await libraryService.getSummary(requireUserId(req));
    res.json({ status: 'success', data: summary });
  }),
};
