import { Request, Response } from 'express';
import { config } from '../config';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId as requireAuth } from '../auth/controllerHelpers';
import { AppError } from '../errors/errors';
import googlePhotosAuthService from '../services/googlePhotosAuth.service';
import googlePhotosService from '../services/googlePhotos.service';
import {
  importGooglePhotosSchema,
  updateGooglePhotosSettingsSchema,
} from '../types/googlePhotos.types';

function buildSettingsRedirect(status: 'connected' | 'error', reason?: string): string {
  const frontendBase = (config.frontendUrl || 'http://localhost:5173').replace(/\/+$/, '');
  const params = new URLSearchParams({
    tab: 'integrations',
    google_photos: status,
  });
  if (reason) {
    params.set('reason', reason);
  }
  return `${frontendBase}/settings?${params.toString()}`;
}

const OAUTH_STATE_COOKIE = 'google_photos_oauth_state';

function oauthStateCookieOptions() {
  return {
    httpOnly: true,
    secure: config.cookie?.secure ?? config.nodeEnv === 'production',
    sameSite: 'lax' as const,
    domain: config.cookie?.domain,
    path: '/api/google-photos/auth',
    maxAge: 10 * 60 * 1000,
  };
}

export const googlePhotosController = {
  getSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const settings = await googlePhotosAuthService.getSettings(userId);
    res.json({ status: 'success', data: settings });
  }),

  updateSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const data = updateGooglePhotosSettingsSchema.parse(req.body);
    const settings = await googlePhotosAuthService.updateSettings(userId, data);
    res.json({ status: 'success', data: settings });
  }),

  getAuthUrl: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const { url, state } = await googlePhotosAuthService.getAuthorizationUrl(userId);
    res.cookie(OAUTH_STATE_COOKIE, state, oauthStateCookieOptions());
    res.json({ status: 'success', data: { url } });
  }),

  handleCallback: async (req: Request, res: Response) => {
    const cookieState =
      typeof req.cookies?.[OAUTH_STATE_COOKIE] === 'string'
        ? req.cookies[OAUTH_STATE_COOKIE]
        : '';
    res.clearCookie(OAUTH_STATE_COOKIE, { path: '/api/google-photos/auth', domain: config.cookie?.domain });

    const errorParam = typeof req.query.error === 'string' ? req.query.error : undefined;
    if (errorParam) {
      const safeReason = errorParam === 'access_denied' ? 'access_denied' : 'auth_failed';
      res.redirect(buildSettingsRedirect('error', safeReason));
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !cookieState) {
      res.redirect(buildSettingsRedirect('error', 'missing_params'));
      return;
    }

    try {
      await googlePhotosAuthService.handleCallback(code, state, cookieState);
      res.redirect(buildSettingsRedirect('connected'));
    } catch (error) {
      const reason = error instanceof AppError ? 'auth_failed' : 'server_error';
      res.redirect(buildSettingsRedirect('error', reason));
    }
  },

  disconnect: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    await googlePhotosAuthService.disconnect(userId);
    const settings = await googlePhotosAuthService.getSettings(userId);
    res.json({ status: 'success', data: settings });
  }),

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
