/**
 * Google OAuth callback redirects
 *
 * Test cases:
 * - GAC-001: A good callback redirects to the tab the user came from
 * - GAC-002: Errors use fixed reasons, never exception text, and go to the known tab (access_denied included)
 * - GAC-003: A missing cookie or a state that does not match is an error and nothing is exchanged
 * - GAC-004: Nothing granted is scope_not_granted (error); part granted is scope_partial (connected)
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import type { Request, Response } from 'express';

const mockConsume = jest.fn<(state: string, cookie: string | undefined) => unknown>();
const mockHandle = jest.fn<(pending: unknown, code: string) => Promise<unknown>>();

jest.mock('../../services/googleAuth.service', () => ({
  __esModule: true,
  default: {
    consumeState: (state: string, cookie: string | undefined) => mockConsume(state, cookie),
    handleCallback: (pending: unknown, code: string) => mockHandle(pending, code),
  },
}));
jest.mock('../../auth/controllerHelpers', () => ({ requireUserId: () => 1 }));

import { googleAuthController } from '../googleAuth.controller';

async function callback(query: Record<string, string>, cookie?: string) {
  const redirect = jest.fn();
  const res = { redirect, clearCookie: jest.fn() } as unknown as Response;
  const req = { query, cookies: cookie === undefined ? {} : { google_oauth_state: cookie } } as unknown as Request;
  await googleAuthController.handleCallback(req, res);
  const url = new URL(String(redirect.mock.calls[0][0]));
  return Object.fromEntries(url.searchParams);
}

const pending = { userId: 1, returnTo: 'backup' };

describe('Google OAuth callback', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockConsume.mockReturnValue(pending);
  });

  it('GAC-001: connected goes back to the tab the user came from', async () => {
    mockHandle.mockResolvedValue({ outcome: 'connected', returnTo: 'backup' });
    expect(await callback({ code: 'c', state: 's' }, 's')).toEqual({ tab: 'backup', google_auth: 'connected' });
  });

  it('GAC-002: access_denied and failures use fixed reasons on the known tab', async () => {
    expect(await callback({ error: 'access_denied', state: 's' }, 's')).toEqual({
      tab: 'backup',
      google_auth: 'error',
      reason: 'access_denied',
    });
    expect(await callback({ error: 'weird <script>', state: 's' }, 's')).toMatchObject({ reason: 'auth_failed' });
    mockHandle.mockRejectedValue(new Error('secret detail from deep inside'));
    const result = await callback({ code: 'c', state: 's' }, 's');
    expect(result).toEqual({ tab: 'backup', google_auth: 'error', reason: 'server_error' });
  });

  it('GAC-003: no cookie, or a state that does not match, is an error and exchanges nothing', async () => {
    expect(await callback({ code: 'c', state: 's' })).toEqual({ tab: 'integrations', google_auth: 'error', reason: 'missing_params' });
    mockConsume.mockReturnValue(null);
    expect(await callback({ code: 'c', state: 's' }, 'other')).toEqual({ tab: 'integrations', google_auth: 'error', reason: 'auth_failed' });
    expect(mockHandle).not.toHaveBeenCalled();
  });

  it('GAC-004: nothing granted is an error, part granted is connected with scope_partial', async () => {
    mockHandle.mockResolvedValueOnce({ outcome: 'not_granted', returnTo: 'integrations' });
    expect(await callback({ code: 'c', state: 's' }, 's')).toEqual({ tab: 'integrations', google_auth: 'error', reason: 'scope_not_granted' });
    mockHandle.mockResolvedValueOnce({ outcome: 'partial', returnTo: 'integrations' });
    expect(await callback({ code: 'c', state: 's' }, 's')).toEqual({ tab: 'integrations', google_auth: 'connected', reason: 'scope_partial' });
  });
});
