/**
 * Plain http is allowed by the Android build, so the app itself must refuse it
 * for public servers on every way in. These check that no sign-in path sends a
 * request, or stores a session, before the address has been checked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkServer, useSession } from '../session';

const setItemAsync = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  setItemAsync,
  getItemAsync: vi.fn(async () => null),
  deleteItemAsync: vi.fn(async () => undefined),
}));
vi.mock('../db', () => ({ getDb: vi.fn(async () => ({})) }));
vi.mock('../../db/schema', () => ({ wipe: vi.fn(async () => undefined) }));

const pairingCode = (serverUrl: string) =>
  JSON.stringify({ serverUrl, pairingToken: 'a'.repeat(64) });

const waysIn: [string, string, (serverUrl: string) => Promise<unknown>][] = [
  ['the server check', '/auth/oidc/config', (url) => checkServer(url)],
  ['password', '/auth/login', (url) => useSession.getState().signInWithPassword(url, 'a@example.com', 'pw')],
  ['QR pairing', '/auth/mobile/pair', (url) => useSession.getState().signInWithPairingPayload(pairingCode(url))],
  ['SSO', '/auth/oidc/mobile-exchange', (url) => useSession.getState().signInWithOidcCode(url, 'code', 'verifier')],
];

describe('sign-in addresses', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    useSession.setState({ session: null });
    setItemAsync.mockClear();
    fetchMock.mockReset();
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: { user: { id: 1 }, accessToken: 'access', refreshToken: 'refresh' },
          })
        )
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each(waysIn)('SES-001: %s refuses http to a public host without sending anything', async (_name, _path, enter) => {
    for (const url of ['http://travel.example.com', 'http://8.8.8.8:5000', 'http://localhost:x@example.com']) {
      await expect(enter(url), url).rejects.toThrow();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(setItemAsync).not.toHaveBeenCalled();
  });

  it.each(waysIn)('SES-002: %s accepts http on the local network', async (_name, path, enter) => {
    await enter('http://192.168.1.5:5000');
    expect(fetchMock.mock.calls[0][0]).toBe(`http://192.168.1.5:5000/api${path}`);
  });
});
