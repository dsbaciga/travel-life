import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('axios');
jest.mock('../_shared/userSettings', () => ({
  getUserIntegrations: jest.fn(),
  updateUserIntegrations: jest.fn(),
}));

import axios from 'axios';
import { getUserIntegrations, updateUserIntegrations } from '../_shared/userSettings';
import { encryptSecret } from '../../security/encryption';
import googlePhotosAuthService from '../googlePhotosAuth.service';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedGetIntegrations = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;
const mockedUpdateIntegrations = updateUserIntegrations as jest.MockedFunction<typeof updateUserIntegrations>;

function baseIntegrations(overrides: Record<string, unknown> = {}) {
  return {
    userId: 1,
    immichApiUrl: null,
    immichApiKey: null,
    weatherApiKey: null,
    aviationstackApiKey: null,
    openrouteserviceApiKey: null,
    llmApiKey: null,
    llmBaseUrl: null,
    llmModel: null,
    smtpProvider: null,
    smtpHost: null,
    smtpPort: null,
    smtpSecure: null,
    smtpUser: null,
    smtpPassword: null,
    smtpFrom: null,
    googlePhotosClientId: null,
    googlePhotosClientSecret: null,
    googlePhotosAccessToken: null,
    googlePhotosRefreshToken: null,
    googlePhotosTokenExpiry: null,
    googlePhotosConnected: false,
    googleMapsApiKey: null,
    ...overrides,
  };
}

describe('googlePhotosAuthService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    googlePhotosAuthService._clearPendingStatesForTesting();
  });

  it('encrypts clientSecret and resets tokens when credentials change', async () => {
    mockedGetIntegrations
      .mockResolvedValueOnce(baseIntegrations() as never)
      .mockResolvedValueOnce(
        baseIntegrations({
          googlePhotosClientId: 'cid-123',
          googlePhotosClientSecret: encryptSecret('secret-xyz'),
        }) as never
      );
    mockedUpdateIntegrations.mockResolvedValue(baseIntegrations() as never);

    const status = await googlePhotosAuthService.updateSettings(1, {
      clientId: 'cid-123',
      clientSecret: 'secret-xyz',
    });

    expect(mockedUpdateIntegrations).toHaveBeenCalledTimes(1);
    const updateArg = mockedUpdateIntegrations.mock.calls[0][1] as Record<string, unknown>;
    expect(updateArg.googlePhotosClientId).toBe('cid-123');
    expect(typeof updateArg.googlePhotosClientSecret).toBe('string');
    expect(String(updateArg.googlePhotosClientSecret)).toMatch(/^enc:v1:/);
    expect(updateArg.googlePhotosConnected).toBe(false);
    expect(status.configured).toBe(true);
    expect(status.clientSecretSet).toBe(true);
    expect(status.connected).toBe(false);
  });

  it('generates an OAuth URL with PKCE S256 and completes callback exchange', async () => {
    const encryptedSecret = encryptSecret('secret-xyz');
    mockedGetIntegrations.mockResolvedValue(
      baseIntegrations({
        googlePhotosClientId: 'cid-123',
        googlePhotosClientSecret: encryptedSecret,
      }) as never
    );
    mockedUpdateIntegrations.mockResolvedValue(baseIntegrations() as never);

    const { url } = await googlePhotosAuthService.getAuthorizationUrl(1);
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://accounts.google.com');
    expect(parsed.searchParams.get('client_id')).toBe('cid-123');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/photospicker.mediaitems.readonly'
    );
    const state = parsed.searchParams.get('state');
    expect(state).toBeTruthy();

    mockedAxios.post.mockResolvedValueOnce({
      data: {
        access_token: 'access-abc',
        refresh_token: 'refresh-def',
        expires_in: 3600,
      },
    } as never);

    const result = await googlePhotosAuthService.handleCallback('auth-code-1', state!);
    expect(result).toEqual({ userId: 1 });

    const saved = mockedUpdateIntegrations.mock.calls[0][1] as Record<string, unknown>;
    expect(String(saved.googlePhotosAccessToken)).toMatch(/^enc:v1:/);
    expect(String(saved.googlePhotosRefreshToken)).toMatch(/^enc:v1:/);
    expect(saved.googlePhotosConnected).toBe(true);

    // State is single-use: replaying it must fail
    await expect(googlePhotosAuthService.handleCallback('auth-code-1', state!)).rejects.toThrow(
      /expired or is invalid/i
    );
  });

  it('refreshes expired access token and disconnects on invalid_grant', async () => {
    mockedGetIntegrations.mockResolvedValue(
      baseIntegrations({
        googlePhotosClientId: 'cid-123',
        googlePhotosClientSecret: encryptSecret('secret-xyz'),
        googlePhotosAccessToken: encryptSecret('old-access'),
        googlePhotosRefreshToken: encryptSecret('refresh-def'),
        googlePhotosTokenExpiry: new Date(Date.now() - 1000),
        googlePhotosConnected: true,
      }) as never
    );
    mockedUpdateIntegrations.mockResolvedValue(baseIntegrations() as never);

    mockedAxios.post.mockResolvedValueOnce({
      data: { access_token: 'new-access', expires_in: 3600 },
    } as never);

    const token = await googlePhotosAuthService.getValidAccessToken(1);
    expect(token).toBe('new-access');

    // Simulate invalid_grant
    const axiosErr = Object.assign(new Error('invalid_grant'), {
      isAxiosError: true,
      response: { status: 400, data: { error: 'invalid_grant' } },
    });
    mockedAxios.isAxiosError.mockReturnValue(true);
    mockedAxios.post.mockRejectedValueOnce(axiosErr);

    await expect(googlePhotosAuthService.refreshAccessToken(1)).rejects.toThrow(
      /expired or was revoked/i
    );
    const cleared = mockedUpdateIntegrations.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(cleared.googlePhotosConnected).toBe(false);
    expect(cleared.googlePhotosRefreshToken).toBeNull();
  });
});
