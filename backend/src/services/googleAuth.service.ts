import crypto from 'crypto';
import axios from 'axios';
import { config } from '../config';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { decryptSecret, encryptSecret } from '../security/encryption';
import {
  getUserIntegrations,
  updateUserIntegrations,
  updateUserIntegrationsIf,
} from './_shared/userSettings';
import { describeGoogleError, formatGoogleError } from './_shared/googleApiError';
import pushNotificationService from './pushNotification.service';
import {
  GOOGLE_OAUTH_FEATURES,
  GOOGLE_SCOPES,
  type GoogleAuthReturnTab,
  type GoogleAuthSettings,
  type GoogleOAuthFeature,
  type UpdateGoogleAuthSettingsInput,
} from '../types/googleAuth.types';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_ABOUT_ENDPOINT = 'https://www.googleapis.com/drive/v3/about';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before expiry
const HTTP_TIMEOUT_MS = 15_000;

const FEATURE_LABELS: Record<GoogleOAuthFeature, string> = {
  photos: 'Google Photos',
  drive: 'Google Drive',
};

export interface PendingOAuthState {
  userId: number;
  codeVerifier: string;
  requestedFeatures: GoogleOAuthFeature[];
  returnTo: GoogleAuthReturnTab;
  expiresAt: number;
}

/** `*_dropped`: that feature worked before, but the Google account just chosen does not include it. */
export type GoogleCallbackOutcome =
  | 'connected'
  | 'partial'
  | 'not_granted'
  | 'drive_dropped'
  | 'photos_dropped';

const pendingStates = new Map<string, PendingOAuthState>();
const inFlightRefreshes = new Map<number, Promise<string>>();

function pruneExpiredStates(now = Date.now()): void {
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) {
      pendingStates.delete(key);
    }
  }
}

function base64UrlEncode(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createCodeChallenge(verifier: string): string {
  const hash = crypto.createHash('sha256').update(verifier).digest();
  return base64UrlEncode(hash);
}

function parseScopes(scopes: string | null | undefined): string[] {
  return (scopes ?? '').split(/\s+/).filter(Boolean);
}

export function hasScope(scopes: string | null | undefined, scope: string): boolean {
  return parseScopes(scopes).includes(scope);
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export function getGoogleOAuthRedirectUri(): string {
  const base = (config.baseUrl || `http://localhost:${config.port}`).replace(/\/+$/, '');
  return `${base}/api/google-auth/callback`;
}

class GoogleAuthService {
  async getSettings(userId: number): Promise<GoogleAuthSettings> {
    const integrations = await getUserIntegrations(userId);
    const clientId = integrations.googleOAuthClientId || null;
    const clientSecretSet = Boolean(integrations.googleOAuthClientSecret);
    const hasRefresh = Boolean(integrations.googleOAuthRefreshToken);
    const scopes = integrations.googleOAuthGrantedScopes;
    return {
      clientId,
      clientSecretSet,
      configured: Boolean(clientId && clientSecretSet),
      redirectUri: getGoogleOAuthRedirectUri(),
      accountEmail: integrations.googleOAuthAccountEmail,
      features: {
        photos: { connected: hasRefresh && hasScope(scopes, GOOGLE_SCOPES.photos) },
        drive: {
          connected: hasRefresh && hasScope(scopes, GOOGLE_SCOPES.drive),
          authExpired: integrations.googleDriveLastBackupStatus === 'auth_expired',
        },
      },
    };
  }

  async updateSettings(userId: number, input: UpdateGoogleAuthSettingsInput): Promise<GoogleAuthSettings> {
    const current = await getUserIntegrations(userId);
    const updateData: Record<string, unknown> = {};

    let credentialsChanged = false;

    if (input.clientId !== undefined) {
      const normalized = input.clientId ? input.clientId.trim() : null;
      if (normalized !== current.googleOAuthClientId) {
        credentialsChanged = true;
      }
      updateData.googleOAuthClientId = normalized;
    }

    if (input.clientSecret !== undefined) {
      const normalized = input.clientSecret ? input.clientSecret.trim() : null;
      if (!normalized) {
        credentialsChanged = credentialsChanged || Boolean(current.googleOAuthClientSecret);
        updateData.googleOAuthClientSecret = null;
      } else {
        // The stored secret is never returned, so a new one cannot be compared: it counts as a change.
        credentialsChanged = true;
        updateData.googleOAuthClientSecret = encryptSecret(normalized);
      }
    }

    // Tokens and the schedule belong to the old client, so they go with it.
    if (credentialsChanged) {
      await this.revokeAtGoogle(current);
      Object.assign(updateData, {
        googleOAuthAccessToken: null,
        googleOAuthRefreshToken: null,
        googleOAuthTokenExpiry: null,
        googleOAuthGrantedScopes: null,
        googleOAuthAccountEmail: null,
        googleDriveAutoBackupEnabled: false,
        ...(current.googleDriveLastBackupStatus === 'auth_expired'
          ? { googleDriveLastBackupStatus: null, googleDriveLastBackupError: null }
          : {}),
      });
    }

    if (Object.keys(updateData).length > 0) {
      await updateUserIntegrations(userId, updateData);
    }

    return this.getSettings(userId);
  }

  async getAuthorizationUrl(
    userId: number,
    input: { features: GoogleOAuthFeature[]; returnTo: GoogleAuthReturnTab }
  ): Promise<{ url: string; state: string }> {
    if (input.features.length === 0) {
      throw new AppError('Choose what to connect: Google Photos, Google Drive backups, or both.', 400);
    }
    const integrations = await getUserIntegrations(userId);
    const clientId = integrations.googleOAuthClientId?.trim();
    const clientSecret = decryptSecret(integrations.googleOAuthClientSecret);

    if (!clientId || !clientSecret) {
      throw new AppError(
        'Save your Google Client ID and Client Secret in Settings before connecting.',
        400
      );
    }

    pruneExpiredStates();
    if (pendingStates.size >= MAX_PENDING_STATES) {
      const oldestKey = pendingStates.keys().next().value;
      if (oldestKey !== undefined) pendingStates.delete(oldestKey);
    }

    // After an expiry the old scopes are still on record: ask for all of them, so that reconnecting
    // one feature brings the others back too.
    const features = GOOGLE_OAUTH_FEATURES.filter(
      (feature) =>
        input.features.includes(feature) ||
        (!integrations.googleOAuthRefreshToken &&
          hasScope(integrations.googleOAuthGrantedScopes, GOOGLE_SCOPES[feature]))
    );

    const state = base64UrlEncode(crypto.randomBytes(32));
    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = createCodeChallenge(codeVerifier);

    pendingStates.set(state, {
      userId,
      codeVerifier,
      requestedFeatures: features,
      returnTo: input.returnTo,
      expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getGoogleOAuthRedirectUri(),
      response_type: 'code',
      scope: features.map((feature) => GOOGLE_SCOPES[feature]).join(' '),
      include_granted_scopes: 'true',
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    return { url: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`, state };
  }

  /**
   * Check the state against the browser's cookie and use it up. Null when the cookie does not
   * match, or the state is unknown or has expired. The state is consumed even for a callback that
   * Google reports as an error, so it cannot be replayed.
   */
  consumeState(state: string, cookieState: string | undefined): PendingOAuthState | null {
    pruneExpiredStates();
    if (!state || !cookieState) return null;

    const a = Buffer.from(state);
    const b = Buffer.from(cookieState);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const pending = pendingStates.get(state);
    if (!pending) return null;
    pendingStates.delete(state);
    return pending.expiresAt <= Date.now() ? null : pending;
  }

  async handleCallback(
    pending: PendingOAuthState,
    code: string
  ): Promise<{ outcome: GoogleCallbackOutcome; returnTo: GoogleAuthReturnTab }> {
    const { userId, returnTo } = pending;
    const integrations = await getUserIntegrations(userId);
    const clientId = integrations.googleOAuthClientId?.trim();
    const clientSecret = decryptSecret(integrations.googleOAuthClientSecret);

    if (!clientId || !clientSecret) {
      throw new AppError('Google credentials are missing. Save them in Settings and try again.', 400);
    }

    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleOAuthRedirectUri(),
      grant_type: 'authorization_code',
      code_verifier: pending.codeVerifier,
    });

    let tokenData: GoogleTokenResponse;
    try {
      const response = await axios.post<GoogleTokenResponse>(GOOGLE_TOKEN_ENDPOINT, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: HTTP_TIMEOUT_MS,
        maxRedirects: 0,
      });
      tokenData = response.data;
    } catch (error) {
      logger.warn(
        `[GoogleAuth] Token exchange failed for user ${userId}: ${formatGoogleError(await describeGoogleError(error))}`
      );
      throw new AppError("Couldn't complete Google sign-in. Check your credentials and redirect URI.", 400);
    }

    if (!tokenData.access_token) {
      throw new AppError("Google didn't return an access token. Try connecting again.", 400);
    }
    // The stored refresh token may belong to another Google account, so it is never kept as a fallback.
    if (!tokenData.refresh_token) {
      throw new AppError(
        "Google didn't return a refresh token. Remove Travel Life from your Google account's connected apps and try again.",
        400
      );
    }

    const requestedScopes = pending.requestedFeatures.map((feature) => GOOGLE_SCOPES[feature]);
    const grantedScopes = tokenData.scope ? parseScopes(tokenData.scope) : requestedScopes;
    const grantedRequested = requestedScopes.filter((scope) => grantedScopes.includes(scope));

    if (grantedRequested.length === 0) {
      return { outcome: 'not_granted', returnTo };
    }

    const driveGranted = grantedScopes.includes(GOOGLE_SCOPES.drive);
    const dropped = (feature: GoogleOAuthFeature) =>
      Boolean(integrations.googleOAuthRefreshToken) &&
      hasScope(integrations.googleOAuthGrantedScopes, GOOGLE_SCOPES[feature]) &&
      !grantedScopes.includes(GOOGLE_SCOPES[feature]);
    const driveDropped = dropped('drive');
    const photosDropped = dropped('photos');
    const accountEmail = driveGranted ? await this.fetchAccountEmail(tokenData.access_token) : null;

    const expiresInSec = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;

    await updateUserIntegrations(userId, {
      googleOAuthAccessToken: encryptSecret(tokenData.access_token),
      googleOAuthRefreshToken: encryptSecret(tokenData.refresh_token),
      googleOAuthTokenExpiry: new Date(Date.now() + expiresInSec * 1000),
      googleOAuthGrantedScopes: grantedScopes.join(' '),
      googleOAuthAccountEmail: accountEmail,
      ...(driveGranted && integrations.googleDriveLastBackupStatus === 'auth_expired'
        ? { googleDriveLastBackupStatus: null, googleDriveLastBackupError: null }
        : {}),
      // As with a disconnect: a schedule that can no longer reach Drive is switched off.
      ...(driveDropped ? { googleDriveAutoBackupEnabled: false } : {}),
    });

    let outcome: GoogleCallbackOutcome = 'connected';
    if (driveDropped) outcome = 'drive_dropped';
    else if (photosDropped) outcome = 'photos_dropped';
    else if (grantedRequested.length < requestedScopes.length) outcome = 'partial';
    return { outcome, returnTo };
  }

  private async fetchAccountEmail(accessToken: string): Promise<string | null> {
    try {
      const response = await axios.get<{ user?: { emailAddress?: string } }>(GOOGLE_ABOUT_ENDPOINT, {
        params: { fields: 'user(emailAddress)' },
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: HTTP_TIMEOUT_MS,
        maxRedirects: 0,
      });
      const email = response.data?.user?.emailAddress;
      return typeof email === 'string' ? email.slice(0, 255) : null;
    } catch (error) {
      logger.debug(`[GoogleAuth] Couldn't read the account email: ${formatGoogleError(await describeGoogleError(error))}`);
      return null;
    }
  }

  async getValidAccessToken(userId: number, feature: GoogleOAuthFeature): Promise<string> {
    const integrations = await getUserIntegrations(userId);
    const label = FEATURE_LABELS[feature];

    if (!integrations.googleOAuthRefreshToken) {
      if (feature === 'drive' && integrations.googleDriveLastBackupStatus === 'auth_expired') {
        throw new AppError('Google Drive access expired. Reconnect your Google account in Settings.', 409);
      }
      throw new AppError(`${label} isn't connected. Connect your Google account in Settings.`, 409);
    }
    if (!hasScope(integrations.googleOAuthGrantedScopes, GOOGLE_SCOPES[feature])) {
      throw new AppError(
        `${label} isn't connected to this Google account. Connect ${label} in Settings.`,
        409
      );
    }

    const accessToken = decryptSecret(integrations.googleOAuthAccessToken);
    const expiry = integrations.googleOAuthTokenExpiry;

    if (accessToken && expiry && expiry.getTime() - Date.now() > TOKEN_REFRESH_BUFFER_MS) {
      return accessToken;
    }

    return this.refreshAccessToken(userId);
  }

  async refreshAccessToken(userId: number): Promise<string> {
    const existing = inFlightRefreshes.get(userId);
    if (existing) {
      return existing;
    }

    const refreshPromise = this.performTokenRefresh(userId).finally(() => {
      inFlightRefreshes.delete(userId);
    });
    inFlightRefreshes.set(userId, refreshPromise);
    return refreshPromise;
  }

  private async performTokenRefresh(userId: number): Promise<string> {
    const integrations = await getUserIntegrations(userId);
    const clientId = integrations.googleOAuthClientId?.trim();
    const clientSecret = decryptSecret(integrations.googleOAuthClientSecret);
    const storedRefresh = integrations.googleOAuthRefreshToken;
    const refreshToken = decryptSecret(storedRefresh);

    if (!clientId || !clientSecret || !storedRefresh || !refreshToken) {
      throw new AppError("Google isn't connected. Connect your Google account in Settings.", 409);
    }

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    let tokenData: GoogleTokenResponse;
    try {
      const response = await axios.post<GoogleTokenResponse>(GOOGLE_TOKEN_ENDPOINT, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: HTTP_TIMEOUT_MS,
        maxRedirects: 0,
      });
      tokenData = response.data;
    } catch (error) {
      const info = await describeGoogleError(error);
      logger.warn(`[GoogleAuth] Token refresh failed for user ${userId}: ${formatGoogleError(info)}`);
      if (info.reasons[0] === 'invalid_grant') {
        await this.handleInvalidGrant(userId, storedRefresh, integrations);
        throw new AppError('Google access expired or was revoked. Reconnect your Google account in Settings.', 409);
      }
      throw new AppError("Couldn't refresh Google access. Try again in a moment.", 502);
    }

    if (!tokenData.access_token) {
      logger.warn(`[GoogleAuth] Token refresh for user ${userId} returned no access token`);
      throw new AppError("Couldn't refresh Google access. Try again in a moment.", 502);
    }

    const expiresInSec = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
    // Only while the connection is still the one this refresh used: a reconnect or disconnect
    // in the meantime must not be overwritten with the old account's token.
    const saved = await updateUserIntegrationsIf(
      userId,
      { googleOAuthRefreshToken: storedRefresh },
      {
        googleOAuthAccessToken: encryptSecret(tokenData.access_token),
        googleOAuthTokenExpiry: new Date(Date.now() + expiresInSec * 1000),
        ...(tokenData.refresh_token ? { googleOAuthRefreshToken: encryptSecret(tokenData.refresh_token) } : {}),
      }
    );
    if (!saved) {
      throw new AppError('Your Google connection changed while we were using it. Try again.', 409);
    }

    return tokenData.access_token;
  }

  /**
   * Google says the grant is gone. Clear the tokens (the scopes stay, so reconnecting can ask for the same ones), but only if the stored refresh token is still the one
   * that failed; the same statement tells us whether this call was the one that did it, so the
   * alert goes out once.
   */
  private async handleInvalidGrant(
    userId: number,
    failedRefreshToken: string,
    integrations: Awaited<ReturnType<typeof getUserIntegrations>>
  ): Promise<void> {
    const driveGranted = hasScope(integrations.googleOAuthGrantedScopes, GOOGLE_SCOPES.drive);
    const cleared = await updateUserIntegrationsIf(
      userId,
      { googleOAuthRefreshToken: failedRefreshToken },
      {
        googleOAuthAccessToken: null,
        googleOAuthRefreshToken: null,
        googleOAuthTokenExpiry: null,
        googleOAuthAccountEmail: null,
        ...(driveGranted
          ? {
              googleDriveLastBackupStatus: 'auth_expired',
              googleDriveLastBackupError:
                'Google Drive access expired. Reconnect your Google account to resume backups.',
            }
          : {}),
      }
    );

    if (cleared && driveGranted && integrations.googleDriveAutoBackupEnabled) {
      try {
        await pushNotificationService.sendToUser(userId, {
          title: 'Google Drive backups paused',
          body: 'Google Drive access expired. Reconnect your Google account to resume backups.',
          url: '/settings?tab=backup',
          tag: 'google-drive-auth-expired',
        });
      } catch (error) {
        logger.warn(
          `[GoogleAuth] Couldn't send the access-expired alert to user ${userId}: ${
            error instanceof Error ? error.name : 'unknown error'
          }`
        );
      }
    }
  }

  /** Best-effort: callers clear the local tokens whatever Google answers. */
  private async revokeAtGoogle(integrations: Awaited<ReturnType<typeof getUserIntegrations>>): Promise<void> {
    const tokenToRevoke =
      decryptSecret(integrations.googleOAuthRefreshToken) ||
      decryptSecret(integrations.googleOAuthAccessToken);

    if (tokenToRevoke) {
      try {
        await axios.post(
          GOOGLE_REVOKE_ENDPOINT,
          new URLSearchParams({ token: tokenToRevoke }).toString(),
          {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            timeout: 8_000,
            maxRedirects: 0,
          }
        );
      } catch (error) {
        logger.debug(
          `[GoogleAuth] Token revoke request failed (continuing): ${formatGoogleError(
            await describeGoogleError(error)
          )}`
        );
      }
    }
  }

  async disconnect(userId: number): Promise<void> {
    const integrations = await getUserIntegrations(userId);
    await this.revokeAtGoogle(integrations);

    await updateUserIntegrations(userId, {
      googleOAuthAccessToken: null,
      googleOAuthRefreshToken: null,
      googleOAuthTokenExpiry: null,
      googleOAuthGrantedScopes: null,
      googleOAuthAccountEmail: null,
      googleDriveAutoBackupEnabled: false,
      ...(integrations.googleDriveLastBackupStatus === 'auth_expired'
        ? { googleDriveLastBackupStatus: null, googleDriveLastBackupError: null }
        : {}),
    });
  }

  /** Test helper to clear pending OAuth states. */
  _clearPendingStatesForTesting(): void {
    pendingStates.clear();
  }
}

export const googleAuthService = new GoogleAuthService();
export default googleAuthService;
