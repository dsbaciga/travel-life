import { Request, Response } from 'express';
import { config } from '../config';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId as requireAuth } from '../auth/controllerHelpers';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import googleAuthService from '../services/googleAuth.service';
import {
  googleAuthUrlSchema,
  updateGoogleAuthSettingsSchema,
  type GoogleAuthCallbackReason,
  type GoogleAuthReturnTab,
} from '../types/googleAuth.types';

const OAUTH_STATE_COOKIE = 'google_oauth_state';
const OAUTH_COOKIE_PATH = '/api/google-auth';

// Only fixed reasons go into the redirect; exception text never does.
function buildSettingsRedirect(
  status: 'connected' | 'error',
  tab: GoogleAuthReturnTab,
  reason?: GoogleAuthCallbackReason
): string {
  const frontendBase = (config.frontendUrl || 'http://localhost:5173').replace(/\/+$/, '');
  const params = new URLSearchParams({ tab, google_auth: status });
  if (reason) {
    params.set('reason', reason);
  }
  return `${frontendBase}/settings?${params.toString()}`;
}

function oauthStateCookieOptions() {
  return {
    httpOnly: true,
    secure: config.cookie?.secure ?? config.nodeEnv === 'production',
    sameSite: 'lax' as const,
    domain: config.cookie?.domain,
    path: OAUTH_COOKIE_PATH,
    maxAge: 10 * 60 * 1000,
  };
}

export const googleAuthController = {
  getSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const settings = await googleAuthService.getSettings(userId);
    res.json({ status: 'success', data: settings });
  }),

  updateSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const data = updateGoogleAuthSettingsSchema.parse(req.body);
    const settings = await googleAuthService.updateSettings(userId, data);
    res.json({ status: 'success', data: settings });
  }),

  getAuthUrl: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const input = googleAuthUrlSchema.parse(req.body);
    const { url, state } = await googleAuthService.getAuthorizationUrl(userId, input);
    res.cookie(OAUTH_STATE_COOKIE, state, oauthStateCookieOptions());
    res.json({ status: 'success', data: { url } });
  }),

  handleCallback: async (req: Request, res: Response) => {
    const cookieState =
      typeof req.cookies?.[OAUTH_STATE_COOKIE] === 'string' ? req.cookies[OAUTH_STATE_COOKIE] : '';
    res.clearCookie(OAUTH_STATE_COOKIE, { path: OAUTH_COOKIE_PATH, domain: config.cookie?.domain });

    const errorParam = typeof req.query.error === 'string' ? req.query.error : undefined;
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    // Checked against the cookie first; the tab is only known (and the state used up) when it matches.
    const pending = state && cookieState ? googleAuthService.consumeState(state, cookieState) : null;
    const tab: GoogleAuthReturnTab = pending?.returnTo ?? 'integrations';

    if (errorParam) {
      res.redirect(
        buildSettingsRedirect('error', tab, errorParam === 'access_denied' ? 'access_denied' : 'auth_failed')
      );
      return;
    }

    if (!code || !state || !cookieState) {
      res.redirect(buildSettingsRedirect('error', tab, 'missing_params'));
      return;
    }

    if (!pending) {
      res.redirect(buildSettingsRedirect('error', tab, 'auth_failed'));
      return;
    }

    try {
      const { outcome, returnTo } = await googleAuthService.handleCallback(pending, code);
      if (outcome === 'not_granted') {
        res.redirect(buildSettingsRedirect('error', returnTo, 'scope_not_granted'));
      } else if (outcome === 'partial') {
        res.redirect(buildSettingsRedirect('connected', returnTo, 'scope_partial'));
      } else if (outcome === 'drive_dropped' || outcome === 'photos_dropped') {
        res.redirect(buildSettingsRedirect('connected', returnTo, outcome));
      } else {
        res.redirect(buildSettingsRedirect('connected', returnTo));
      }
    } catch (error) {
      if (!(error instanceof AppError)) {
        logger.error(`[GoogleAuth] Callback failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      }
      res.redirect(buildSettingsRedirect('error', tab, error instanceof AppError ? 'auth_failed' : 'server_error'));
    }
  },

  disconnect: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    await googleAuthService.disconnect(userId);
    const settings = await googleAuthService.getSettings(userId);
    res.json({ status: 'success', data: settings });
  }),
};

export default googleAuthController;
