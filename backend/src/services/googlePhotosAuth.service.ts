import crypto from 'crypto';
import axios from 'axios';
import { config } from '../config';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { decryptSecret, encryptSecret } from '../security/encryption';
import { getUserIntegrations, updateUserIntegrations } from './_shared/userSettings';
import type {
  GooglePhotosSettingsStatus,
  UpdateGooglePhotosSettingsInput,
} from '../types/googlePhotos.types';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const PICKER_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before expiry
const HTTP_TIMEOUT_MS = 15_000;

interface PendingOAuthState {
  userId: number;
  codeVerifier: string;
  expiresAt: number;
}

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

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export function getGooglePhotosRedirectUri(): string {
  const base = (config.baseUrl || `http://localhost:${config.port}`).replace(/\/+$/, '');
  return `${base}/api/google-photos/auth/callback`;
}

class GooglePhotosAuthService {
  async getSettings(userId: number): Promise<GooglePhotosSettingsStatus> {
    const integrations = await getUserIntegrations(userId);
    const clientId = integrations.googlePhotosClientId || null;
    const clientSecretSet = Boolean(integrations.googlePhotosClientSecret);
    return {
      clientId,
      clientSecretSet,
      configured: Boolean(clientId && clientSecretSet),
      connected: Boolean(integrations.googlePhotosConnected && integrations.googlePhotosRefreshToken),
      redirectUri: getGooglePhotosRedirectUri(),
    };
  }

  async updateSettings(
    userId: number,
    input: UpdateGooglePhotosSettingsInput
  ): Promise<GooglePhotosSettingsStatus> {
    const current = await getUserIntegrations(userId);
    const updateData: Record<string, unknown> = {};

    let credentialsChanged = false;
    let credentialsCleared = false;

    if (input.clientId !== undefined) {
      const normalized = input.clientId ? input.clientId.trim() : null;
      if (normalized !== current.googlePhotosClientId) {
        credentialsChanged = true;
      }
      if (!normalized) {
        credentialsCleared = true;
      }
      updateData.googlePhotosClientId = normalized;
    }

    if (input.clientSecret !== undefined) {
      const normalized = input.clientSecret ? input.clientSecret.trim() : null;
      if (!normalized) {
        credentialsCleared = true;
        updateData.googlePhotosClientSecret = null;
      } else {
        credentialsChanged = true;
        updateData.googlePhotosClientSecret = encryptSecret(normalized);
      }
    }

    // If credentials changed or were cleared, existing OAuth tokens belong to the old client
    if (credentialsChanged || credentialsCleared) {
      updateData.googlePhotosAccessToken = null;
      updateData.googlePhotosRefreshToken = null;
      updateData.googlePhotosTokenExpiry = null;
      updateData.googlePhotosConnected = false;
    }

    if (Object.keys(updateData).length > 0) {
      await updateUserIntegrations(userId, updateData);
    }

    return this.getSettings(userId);
  }

  async getAuthorizationUrl(userId: number): Promise<{ url: string; state: string }> {
    const integrations = await getUserIntegrations(userId);
    const clientId = integrations.googlePhotosClientId?.trim();
    const clientSecret = decryptSecret(integrations.googlePhotosClientSecret);

    if (!clientId || !clientSecret) {
      throw new AppError(
        'Save your Google Photos Client ID and Client Secret in Settings before connecting.',
        400
      );
    }

    pruneExpiredStates();
    if (pendingStates.size >= MAX_PENDING_STATES) {
      const oldestKey = pendingStates.keys().next().value;
      if (oldestKey !== undefined) pendingStates.delete(oldestKey);
    }

    const state = base64UrlEncode(crypto.randomBytes(32));
    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = createCodeChallenge(codeVerifier);

    pendingStates.set(state, {
      userId,
      codeVerifier,
      expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getGooglePhotosRedirectUri(),
      response_type: 'code',
      scope: PICKER_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    return { url: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`, state };
  }

  async handleCallback(
    code: string,
    state: string,
    cookieState?: string
  ): Promise<{ userId: number }> {
    pruneExpiredStates();

    if (cookieState !== undefined) {
      const a = Buffer.from(state);
      const b = Buffer.from(cookieState);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw new AppError('That sign-in link expired or is invalid. Try connecting again.', 400);
      }
    }

    const pending = pendingStates.get(state);
    if (!pending) {
      throw new AppError('That sign-in link expired or is invalid. Try connecting again.', 400);
    }
    // Single-use state token
    pendingStates.delete(state);

    if (pending.expiresAt <= Date.now()) {
      throw new AppError('That sign-in link expired. Try connecting again.', 400);
    }

    const integrations = await getUserIntegrations(pending.userId);
    const clientId = integrations.googlePhotosClientId?.trim();
    const clientSecret = decryptSecret(integrations.googlePhotosClientSecret);

    if (!clientId || !clientSecret) {
      throw new AppError('Google Photos credentials are missing. Save them in Settings and try again.', 400);
    }

    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGooglePhotosRedirectUri(),
      grant_type: 'authorization_code',
      code_verifier: pending.codeVerifier,
    });

    let tokenData: GoogleTokenResponse;
    try {
      const response = await axios.post<GoogleTokenResponse>(GOOGLE_TOKEN_ENDPOINT, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: HTTP_TIMEOUT_MS,
      });
      tokenData = response.data;
    } catch (error) {
      logger.warn(
        `[GooglePhotosAuth] Token exchange failed for user ${pending.userId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw new AppError("Couldn't complete Google Photos sign-in. Check your credentials and redirect URI.", 400);
    }

    if (!tokenData.access_token) {
      throw new AppError("Google didn't return an access token. Try connecting again.", 400);
    }

    const expiresInSec = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
    const tokenExpiry = new Date(Date.now() + expiresInSec * 1000);

    const existingRefresh = integrations.googlePhotosRefreshToken;
    const encryptedRefresh = tokenData.refresh_token
      ? encryptSecret(tokenData.refresh_token)
      : existingRefresh;

    if (!encryptedRefresh) {
      throw new AppError(
        "Google didn't return a refresh token. Disconnect in your Google account and try again.",
        400
      );
    }

    await updateUserIntegrations(pending.userId, {
      googlePhotosAccessToken: encryptSecret(tokenData.access_token),
      googlePhotosRefreshToken: encryptedRefresh,
      googlePhotosTokenExpiry: tokenExpiry,
      googlePhotosConnected: true,
    });

    return { userId: pending.userId };
  }

  async getValidAccessToken(userId: number): Promise<string> {
    const integrations = await getUserIntegrations(userId);
    if (!integrations.googlePhotosConnected) {
      throw new AppError('Google Photos is not connected. Connect your account in Settings.', 401);
    }

    const accessToken = decryptSecret(integrations.googlePhotosAccessToken);
    const expiry = integrations.googlePhotosTokenExpiry;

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
    const clientId = integrations.googlePhotosClientId?.trim();
    const clientSecret = decryptSecret(integrations.googlePhotosClientSecret);
    const refreshToken = decryptSecret(integrations.googlePhotosRefreshToken);

    if (!clientId || !clientSecret || !refreshToken) {
      await this.clearTokens(userId);
      throw new AppError('Google Photos connection expired. Reconnect in Settings.', 401);
    }

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    try {
      const response = await axios.post<GoogleTokenResponse>(GOOGLE_TOKEN_ENDPOINT, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: HTTP_TIMEOUT_MS,
      });

      const tokenData = response.data;
      if (!tokenData.access_token) {
        throw new Error('Missing access_token in refresh response');
      }

      const expiresInSec = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
      const tokenExpiry = new Date(Date.now() + expiresInSec * 1000);

      await updateUserIntegrations(userId, {
        googlePhotosAccessToken: encryptSecret(tokenData.access_token),
        ...(tokenData.refresh_token
          ? { googlePhotosRefreshToken: encryptSecret(tokenData.refresh_token) }
          : {}),
        googlePhotosTokenExpiry: tokenExpiry,
        googlePhotosConnected: true,
      });

      return tokenData.access_token;
    } catch (error) {
      const errorData = axios.isAxiosError(error) ? (error.response?.data as { error?: string } | undefined) : undefined;
      logger.warn(
        `[GooglePhotosAuth] Token refresh failed for user ${userId}: ${errorData?.error ?? (error instanceof Error ? error.message : String(error))}`
      );
      if (errorData?.error === 'invalid_grant' || (axios.isAxiosError(error) && error.response?.status === 400)) {
        await this.clearTokens(userId);
        throw new AppError('Google Photos access expired or was revoked. Reconnect in Settings.', 401);
      }
      throw new AppError("Couldn't refresh Google Photos access. Try again in a moment.", 502);
    }
  }

  async disconnect(userId: number): Promise<void> {
    const integrations = await getUserIntegrations(userId);
    const tokenToRevoke =
      decryptSecret(integrations.googlePhotosRefreshToken) ||
      decryptSecret(integrations.googlePhotosAccessToken);

    if (tokenToRevoke) {
      try {
        await axios.post(
          GOOGLE_REVOKE_ENDPOINT,
          new URLSearchParams({ token: tokenToRevoke }).toString(),
          {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            timeout: 8_000,
          }
        );
      } catch (error) {
        // Best-effort revocation: always clear local tokens even if Google rejects an already-expired token.
        logger.debug(
          `[GooglePhotosAuth] Token revoke request failed (continuing disconnect): ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }

    await this.clearTokens(userId);
  }

  private async clearTokens(userId: number): Promise<void> {
    await updateUserIntegrations(userId, {
      googlePhotosAccessToken: null,
      googlePhotosRefreshToken: null,
      googlePhotosTokenExpiry: null,
      googlePhotosConnected: false,
    });
  }

  /** Test helper to clear pending OAuth states. */
  _clearPendingStatesForTesting(): void {
    pendingStates.clear();
  }
}

export const googlePhotosAuthService = new GooglePhotosAuthService();
export default googlePhotosAuthService;
