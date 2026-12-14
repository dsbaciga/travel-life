/**
 * Google Auth Service Tests
 *
 * Test cases:
 * - GAU-001: Changing credentials encrypts the secret, clears tokens and turns automatic backups off
 * - GAU-002: The consent URL uses PKCE S256, incremental scopes and the one callback address
 * - GAU-003: The callback stores Google's granted scopes and the account email, and the state is single use
 * - GAU-004: The state must match the browser cookie; a missing refresh token is an error
 * - GAU-005: Nothing granted saves nothing; partial consent keeps what was granted
 * - GAU-006: getValidAccessToken answers 409 for a missing connection or scope, and reuses a fresh token
 * - GAU-007: Concurrent refreshes (Photos and Drive) share one request
 * - GAU-008: invalid_grant clears the connection once, marks Drive expired and sends one push
 * - GAU-009: Other refresh failures, and a connection renewed meanwhile, are left alone
 * - GAU-010: Disconnect revokes at Google, clears tokens and turns automatic backups off
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('axios');
jest.mock('../_shared/userSettings', () => ({
  getUserIntegrations: jest.fn(),
  updateUserIntegrations: jest.fn(),
  updateUserIntegrationsIf: jest.fn(),
}));
jest.mock('../pushNotification.service', () => ({
  __esModule: true,
  default: { sendToUser: jest.fn() },
}));

import axios from 'axios';
import { getUserIntegrations, updateUserIntegrations, updateUserIntegrationsIf } from '../_shared/userSettings';
import pushNotificationService from '../pushNotification.service';
import { encryptSecret } from '../../security/encryption';
import googleAuthService from '../googleAuth.service';
import { GOOGLE_SCOPES } from '../../types/googleAuth.types';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedGet = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;
const mockedUpdate = updateUserIntegrations as jest.MockedFunction<typeof updateUserIntegrations>;
const mockedUpdateIf = updateUserIntegrationsIf as jest.MockedFunction<typeof updateUserIntegrationsIf>;
const mockedPush = pushNotificationService.sendToUser as jest.MockedFunction<typeof pushNotificationService.sendToUser>;

const REFRESH_CIPHER = encryptSecret('refresh-def');

function integrations(overrides: Record<string, unknown> = {}) {
  return {
    userId: 1,
    googleOAuthClientId: 'cid-123',
    googleOAuthClientSecret: encryptSecret('secret-xyz'),
    googleOAuthAccessToken: null,
    googleOAuthRefreshToken: null,
    googleOAuthTokenExpiry: null,
    googleOAuthGrantedScopes: null,
    googleOAuthAccountEmail: null,
    googleDriveAutoBackupEnabled: false,
    googleDriveLastBackupStatus: null,
    googleDriveLastBackupError: null,
    ...overrides,
  };
}

function connected(overrides: Record<string, unknown> = {}) {
  return integrations({
    googleOAuthAccessToken: encryptSecret('old-access'),
    googleOAuthRefreshToken: REFRESH_CIPHER,
    googleOAuthTokenExpiry: new Date(Date.now() - 1000),
    googleOAuthGrantedScopes: `${GOOGLE_SCOPES.photos} ${GOOGLE_SCOPES.drive}`,
    ...overrides,
  });
}

function googleError(status: number, data: unknown) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } });
}

async function startAuth(features: Array<'photos' | 'drive'>, returnTo: 'integrations' | 'backup' = 'backup') {
  mockedGet.mockResolvedValue(integrations() as never);
  const { url, state } = await googleAuthService.getAuthorizationUrl(1, { features, returnTo });
  return { url: new URL(url), state };
}

function pendingFor(state: string) {
  const pending = googleAuthService.consumeState(state, state);
  if (!pending) throw new Error('state not found');
  return pending;
}

describe('googleAuthService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    googleAuthService._clearPendingStatesForTesting();
    mockedUpdate.mockResolvedValue({} as never);
    mockedUpdateIf.mockResolvedValue(true);
  });

  it('GAU-001: encrypts the secret, clears tokens and turns automatic backups off when credentials change', async () => {
    mockedGet.mockResolvedValue(integrations({ googleOAuthClientId: 'old-id' }) as never);

    await googleAuthService.updateSettings(1, { clientId: 'cid-123', clientSecret: 'secret-xyz' });

    const data = mockedUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(data.googleOAuthClientId).toBe('cid-123');
    expect(String(data.googleOAuthClientSecret)).toMatch(/^enc:v1:/);
    expect(data.googleOAuthRefreshToken).toBeNull();
    expect(data.googleOAuthGrantedScopes).toBeNull();
    expect(data.googleOAuthAccountEmail).toBeNull();
    expect(data.googleDriveAutoBackupEnabled).toBe(false);
  });

  it('GAU-001b: sending the stored Client ID again is not a change', async () => {
    mockedGet.mockResolvedValue(connected() as never);
    await googleAuthService.updateSettings(1, { clientId: 'cid-123' });
    const data = mockedUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(data).toEqual({ googleOAuthClientId: 'cid-123' });
  });

  it('GAU-002: builds a PKCE S256 URL with incremental scopes for the single callback', async () => {
    const { url } = await startAuth(['photos', 'drive']);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('include_granted_scopes')).toBe('true');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('scope')).toBe(`${GOOGLE_SCOPES.photos} ${GOOGLE_SCOPES.drive}`);
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/api\/google-auth\/callback$/);

    const drive = await startAuth(['drive']);
    expect(drive.url.searchParams.get('scope')).toBe(GOOGLE_SCOPES.drive);
  });

  it('GAU-003: stores the granted scopes and account email, and the state is single use', async () => {
    const { state } = await startAuth(['drive']);
    mockedAxios.post.mockResolvedValueOnce({
      data: { access_token: 'access-abc', refresh_token: 'refresh-def', expires_in: 3600, scope: `${GOOGLE_SCOPES.photos} ${GOOGLE_SCOPES.drive}` },
    } as never);
    mockedAxios.get.mockResolvedValueOnce({ data: { user: { emailAddress: 'me@example.com' } } } as never);

    const pending = pendingFor(state);
    expect(pending.returnTo).toBe('backup');
    const result = await googleAuthService.handleCallback(pending, 'code-1');

    expect(result).toEqual({ outcome: 'connected', returnTo: 'backup' });
    const saved = mockedUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(saved.googleOAuthGrantedScopes).toBe(`${GOOGLE_SCOPES.photos} ${GOOGLE_SCOPES.drive}`);
    expect(saved.googleOAuthAccountEmail).toBe('me@example.com');
    expect(String(saved.googleOAuthAccessToken)).toMatch(/^enc:v1:/);
    expect(String(saved.googleOAuthRefreshToken)).toMatch(/^enc:v1:/);
    expect(googleAuthService.consumeState(state, state)).toBeNull();
  });

  it('GAU-004: a state that does not match the cookie is refused, and a missing refresh token is an error', async () => {
    const { state } = await startAuth(['photos']);
    expect(googleAuthService.consumeState(state, 'something-else-entirely-different-value')).toBeNull();
    expect(googleAuthService.consumeState(state, undefined)).toBeNull();

    mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'access-abc', expires_in: 3600 } } as never);
    mockedGet.mockResolvedValue(connected() as never);
    await expect(googleAuthService.handleCallback(pendingFor(state), 'code-1')).rejects.toThrow(/refresh token/i);
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it('GAU-005: nothing granted saves nothing; partial consent keeps what was granted', async () => {
    const none = await startAuth(['drive']);
    mockedAxios.post.mockResolvedValueOnce({
      data: { access_token: 'a', refresh_token: 'r', scope: 'openid' },
    } as never);
    const denied = await googleAuthService.handleCallback(pendingFor(none.state), 'code');
    expect(denied.outcome).toBe('not_granted');
    expect(mockedUpdate).not.toHaveBeenCalled();

    const both = await startAuth(['photos', 'drive']);
    mockedAxios.post.mockResolvedValueOnce({
      data: { access_token: 'a', refresh_token: 'r', scope: GOOGLE_SCOPES.photos },
    } as never);
    const partial = await googleAuthService.handleCallback(pendingFor(both.state), 'code');
    expect(partial.outcome).toBe('partial');
    expect((mockedUpdate.mock.calls[0][1] as Record<string, unknown>).googleOAuthGrantedScopes).toBe(GOOGLE_SCOPES.photos);
  });

  it('GAU-005b: another Google account without Drive turns automatic backups off and says so', async () => {
    mockedGet.mockResolvedValue(connected({ googleDriveAutoBackupEnabled: true }) as never);
    const { state } = await googleAuthService.getAuthorizationUrl(1, { features: ['photos'], returnTo: 'integrations' });
    const pending = googleAuthService.consumeState(state, state)!;
    mockedAxios.post.mockResolvedValue({
      data: { access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: GOOGLE_SCOPES.photos },
    });
    const result = await googleAuthService.handleCallback(pending, 'code');
    expect(result.outcome).toBe('drive_dropped');
    expect(mockedUpdate.mock.calls[0][1]).toMatchObject({ googleDriveAutoBackupEnabled: false });
  });

  it('GAU-005c: after an expiry, reconnecting one feature asks for all that were connected', async () => {
    mockedGet.mockResolvedValue(connected({ googleOAuthRefreshToken: null }) as never);
    const { url } = await googleAuthService.getAuthorizationUrl(1, { features: ['drive'], returnTo: 'backup' });
    expect(new URL(url).searchParams.get('scope')).toBe(`${GOOGLE_SCOPES.photos} ${GOOGLE_SCOPES.drive}`);
  });

  it('GAU-006: answers 409 for a missing connection or scope, and reuses a fresh token', async () => {
    mockedGet.mockResolvedValue(integrations() as never);
    await expect(googleAuthService.getValidAccessToken(1, 'drive')).rejects.toMatchObject({ statusCode: 409 });

    mockedGet.mockResolvedValue(connected({ googleOAuthGrantedScopes: GOOGLE_SCOPES.photos }) as never);
    await expect(googleAuthService.getValidAccessToken(1, 'drive')).rejects.toMatchObject({ statusCode: 409 });

    mockedGet.mockResolvedValue(
      connected({ googleOAuthTokenExpiry: new Date(Date.now() + 3_600_000), googleOAuthAccessToken: encryptSecret('fresh') }) as never
    );
    await expect(googleAuthService.getValidAccessToken(1, 'photos')).resolves.toBe('fresh');
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('GAU-007: shares one refresh between Photos and Drive callers', async () => {
    mockedGet.mockResolvedValue(connected() as never);
    mockedAxios.post.mockResolvedValue({ data: { access_token: 'new-access', expires_in: 3600 } } as never);

    const [a, b] = await Promise.all([
      googleAuthService.getValidAccessToken(1, 'photos'),
      googleAuthService.getValidAccessToken(1, 'drive'),
    ]);

    expect(a).toBe('new-access');
    expect(b).toBe('new-access');
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    // Written only while the refresh token is still the one that was used.
    expect(mockedUpdateIf.mock.calls[0][1]).toEqual({ googleOAuthRefreshToken: REFRESH_CIPHER });
  });

  it('GAU-008: invalid_grant clears the connection once, marks Drive expired and sends one push', async () => {
    mockedGet.mockResolvedValue(connected({ googleDriveAutoBackupEnabled: true }) as never);
    mockedAxios.post.mockRejectedValue(googleError(400, { error: 'invalid_grant' }));

    await expect(googleAuthService.refreshAccessToken(1)).rejects.toMatchObject({ statusCode: 409 });

    expect(mockedUpdateIf.mock.calls[0][1]).toEqual({ googleOAuthRefreshToken: REFRESH_CIPHER });
    const cleared = mockedUpdateIf.mock.calls[0][2] as Record<string, unknown>;
    expect(cleared.googleOAuthRefreshToken).toBeNull();
    expect(cleared.googleDriveLastBackupStatus).toBe('auth_expired');
    expect(mockedPush).toHaveBeenCalledTimes(1);

    // A second caller that lost the race changes nothing and sends nothing.
    mockedPush.mockClear();
    mockedUpdateIf.mockResolvedValue(false);
    await expect(googleAuthService.refreshAccessToken(1)).rejects.toMatchObject({ statusCode: 409 });
    expect(mockedPush).not.toHaveBeenCalled();
  });

  it('GAU-008b: no push when automatic backups are off', async () => {
    mockedGet.mockResolvedValue(connected() as never);
    mockedAxios.post.mockRejectedValue(googleError(400, { error: 'invalid_grant' }));
    await expect(googleAuthService.refreshAccessToken(1)).rejects.toThrow();
    expect(mockedPush).not.toHaveBeenCalled();
  });

  it('GAU-009: other failures leave the connection alone, even another HTTP 400', async () => {
    mockedGet.mockResolvedValue(connected() as never);
    mockedAxios.post.mockRejectedValue(googleError(400, { error: 'invalid_client' }));
    await expect(googleAuthService.refreshAccessToken(1)).rejects.toMatchObject({ statusCode: 502 });
    mockedAxios.post.mockRejectedValue(googleError(503, {}));
    await expect(googleAuthService.refreshAccessToken(1)).rejects.toMatchObject({ statusCode: 502 });
    expect(mockedUpdateIf).not.toHaveBeenCalled();
    expect(mockedPush).not.toHaveBeenCalled();
  });

  it('GAU-009b: a refresh that finishes after a reconnect does not overwrite the new tokens', async () => {
    mockedGet.mockResolvedValue(connected() as never);
    mockedAxios.post.mockResolvedValue({ data: { access_token: 'late', expires_in: 3600 } } as never);
    mockedUpdateIf.mockResolvedValue(false);
    await expect(googleAuthService.refreshAccessToken(1)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('GAU-010: disconnect revokes at Google, clears tokens and turns automatic backups off', async () => {
    mockedGet.mockResolvedValue(connected({ googleDriveLastBackupStatus: 'auth_expired' }) as never);
    mockedAxios.post.mockResolvedValue({ data: {} } as never);

    await googleAuthService.disconnect(1);

    expect(String(mockedAxios.post.mock.calls[0][0])).toBe('https://oauth2.googleapis.com/revoke');
    const data = mockedUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(data.googleOAuthRefreshToken).toBeNull();
    expect(data.googleOAuthGrantedScopes).toBeNull();
    expect(data.googleDriveAutoBackupEnabled).toBe(false);
    expect(data.googleDriveLastBackupStatus).toBeNull();
  });
});
