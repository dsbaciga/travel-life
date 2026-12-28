/**
 * Browser Extension Auth Tests
 *
 * Test cases:
 * - BEXT-AUTH-001: A valid token sets req.browserExtension and never req.user
 * - BEXT-AUTH-002: A missing or non-Bearer header is refused with 401
 * - BEXT-AUTH-003: An unknown token is refused with 401
 * - BEXT-AUTH-004: An ordinary access token is refused by the extension middleware
 * - BEXT-AUTH-005: An extension token is refused by the session middleware
 * - BEXT-AUTH-006: A database fault is passed on, not reported as a revoked token
 * - BEXT-AUTH-007: An extension request passes the CSRF check without cookies
 */
import { Request, Response, NextFunction } from 'express';

const mockPrisma = {
  browserExtensionConnection: { findUnique: jest.fn(), updateMany: jest.fn() },
  user: { findUnique: jest.fn() },
};

jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../../services/tokenBlacklist.service', () => ({ isBlacklisted: () => false }));

import { authenticateBrowserExtension } from '../browserExtensionAuth';
import { authenticate } from '../auth';
import { generateAccessToken } from '../../auth/jwt';
import { validateCsrf } from '../../security/csrf';

const TOKEN = `tlx_${'cd'.repeat(32)}`;
const findConnection = mockPrisma.browserExtensionConnection.findUnique;

async function run(
  middleware: typeof authenticate,
  authorization?: string
): Promise<{ req: Request; next: jest.Mock }> {
  const req = { headers: authorization ? { authorization } : {} } as unknown as Request;
  const next = jest.fn();
  await middleware(req, {} as Response, next as NextFunction);
  return { req, next };
}

describe('authenticateBrowserExtension', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    findConnection.mockResolvedValue({ id: 5, userId: 1, lastUsedAt: new Date() });
  });

  it('BEXT-AUTH-001: sets req.browserExtension and not req.user', async () => {
    const { req, next } = await run(authenticateBrowserExtension, `Bearer ${TOKEN}`);

    expect(next).toHaveBeenCalledWith();
    expect(req.browserExtension).toEqual({ connectionId: 5, userId: 1 });
    expect(req.user).toBeUndefined();
  });

  it.each([undefined, TOKEN, 'Basic abc', 'Bearer '])(
    'BEXT-AUTH-002: refuses the header %s',
    async (header) => {
      const { next } = await run(authenticateBrowserExtension, header);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
      expect(findConnection).not.toHaveBeenCalled();
    }
  );

  it('BEXT-AUTH-003: refuses an unknown token', async () => {
    findConnection.mockResolvedValue(null);
    const { req, next } = await run(authenticateBrowserExtension, `Bearer ${TOKEN}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(req.browserExtension).toBeUndefined();
  });

  it('BEXT-AUTH-004: refuses an ordinary access token', async () => {
    const jwt = generateAccessToken({ id: 1, userId: 1, email: 'a@b.test', passwordVersion: 0 });
    const { next } = await run(authenticateBrowserExtension, `Bearer ${jwt}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(findConnection).not.toHaveBeenCalled();
  });

  it('BEXT-AUTH-005: authenticate refuses an extension token', async () => {
    const { req, next } = await run(authenticate, `Bearer ${TOKEN}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(req.user).toBeUndefined();
    expect(findConnection).not.toHaveBeenCalled();
  });

  it('BEXT-AUTH-006: passes a database fault through', async () => {
    const fault = new Error('connection refused');
    findConnection.mockRejectedValue(fault);
    const { next } = await run(authenticateBrowserExtension, `Bearer ${TOKEN}`);

    expect(next).toHaveBeenCalledWith(fault);
  });

  it('BEXT-AUTH-007: a cookie-less bearer POST needs no CSRF token', () => {
    const next = jest.fn();
    validateCsrf(
      {
        method: 'POST',
        path: '/browser-extension/links',
        headers: { authorization: `Bearer ${TOKEN}` },
        cookies: {},
      } as unknown as Request,
      {} as Response,
      next
    );
    expect(next).toHaveBeenCalledWith();
  });
});
