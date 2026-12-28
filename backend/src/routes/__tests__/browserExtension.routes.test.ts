/**
 * Browser Extension Route and Controller Tests
 *
 * Test cases:
 * - BEXT-RT-001: Each route carries exactly one of the two authentication schemes
 * - BEXT-RT-002: No router-level middleware, so the schemes never mix
 * - BEXT-RT-003: Creating a connection answers 201 with the envelope
 * - BEXT-RT-004: A name over 100 characters is rejected
 * - BEXT-RT-005: Saving a link goes through savedLinkService for the token's user
 * - BEXT-RT-006: An invalid link is rejected before the service
 * - BEXT-RT-007: Self-revoke deletes the connection the token belongs to
 * - BEXT-RT-008: Context is read for the token's user
 * - BEXT-RT-009: The app mounts the router ahead of every bare /api router
 */
const mockSessionAuth = jest.fn();
const mockExtensionAuth = jest.fn();
jest.mock('../../middleware/auth', () => ({ authenticate: mockSessionAuth }));
jest.mock('../../middleware/browserExtensionAuth', () => ({
  authenticateBrowserExtension: mockExtensionAuth,
}));

const mockExtensionService = {
  getConnections: jest.fn(),
  createConnection: jest.fn(),
  deleteConnection: jest.fn(),
  getContext: jest.fn(),
};
jest.mock('../../services/browserExtension.service', () => ({
  __esModule: true,
  default: mockExtensionService,
}));

const mockCreateSavedLink = jest.fn();
jest.mock('../../services/savedLink.service', () => ({
  __esModule: true,
  default: { createSavedLink: mockCreateSavedLink },
}));

import { readFileSync } from 'fs';
import { join } from 'path';
import type { Request, Response, NextFunction, Router } from 'express';
import routes from '../browserExtension.routes';
import {
  browserExtensionConnectionController,
  browserExtensionController,
} from '../../controllers/browserExtension.controller';

interface Layer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ handle: unknown }>;
  };
}

const layers = (routes as Router).stack as unknown as Layer[];

async function call(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Record<string, unknown>
) {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  handler(req as unknown as Request, res as unknown as Response, next);
  await new Promise((resolve) => setImmediate(resolve));
  return { res, next };
}

const extensionRequest = (body: unknown = {}) => ({
  body,
  params: {},
  browserExtension: { connectionId: 5, userId: 1 },
});

describe('browser extension routes', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['get', '/connections', mockSessionAuth],
    ['post', '/connections', mockSessionAuth],
    ['delete', '/connections/:id', mockSessionAuth],
    ['get', '/context', mockExtensionAuth],
    ['post', '/links', mockExtensionAuth],
    ['delete', '/connection', mockExtensionAuth],
  ])('BEXT-RT-001: %s %s is authenticated', (method, path, expected) => {
    const layer = layers.find((l) => l.route?.path === path && l.route.methods[method]);
    const handles = layer?.route?.stack.map((s) => s.handle) ?? [];

    expect(handles[0]).toBe(expected);
    const other = expected === mockSessionAuth ? mockExtensionAuth : mockSessionAuth;
    expect(handles).not.toContain(other);
  });

  it('BEXT-RT-002: registers routes only', () => {
    expect(layers.every((l) => l.route !== undefined)).toBe(true);
    expect(layers).toHaveLength(6);
  });

  it('BEXT-RT-003: creating a connection answers 201', async () => {
    mockExtensionService.createConnection.mockResolvedValue({ id: 1, token: 'tlx_x' });

    const { res } = await call(browserExtensionConnectionController.createConnection, {
      user: { userId: 1, passwordVersion: 2 },
      body: { name: '  Chrome on Windows  ' },
      params: {},
    });

    expect(mockExtensionService.createConnection).toHaveBeenCalledWith(
      1,
      { name: 'Chrome on Windows' },
      2
    );
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { id: 1, token: 'tlx_x' },
    });
  });

  it('BEXT-RT-004: rejects an over-long name', async () => {
    const { next } = await call(browserExtensionConnectionController.createConnection, {
      user: { userId: 1 },
      body: { name: 'x'.repeat(101) },
      params: {},
    });

    expect(next).toHaveBeenCalled();
    expect(mockExtensionService.createConnection).not.toHaveBeenCalled();
  });

  it('BEXT-RT-005: saves a link for the token user', async () => {
    mockCreateSavedLink.mockResolvedValue({ id: 3 });

    const { res } = await call(
      browserExtensionController.createLink,
      extensionRequest({ url: 'https://example.com/a', tripId: 7 })
    );

    expect(mockCreateSavedLink).toHaveBeenCalledWith(1, {
      url: 'https://example.com/a',
      tripId: 7,
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { id: 3 } });
  });

  it('BEXT-RT-006: rejects a link that is not http', async () => {
    const { next } = await call(
      browserExtensionController.createLink,
      extensionRequest({ url: 'javascript:alert(1)' })
    );

    expect(next).toHaveBeenCalled();
    expect(mockCreateSavedLink).not.toHaveBeenCalled();
  });

  it('BEXT-RT-007: revokes its own connection', async () => {
    mockExtensionService.deleteConnection.mockResolvedValue({ success: true });

    const { res } = await call(browserExtensionController.revokeOwnConnection, extensionRequest());

    expect(mockExtensionService.deleteConnection).toHaveBeenCalledWith(1, 5);
    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { success: true } });
  });
  it('BEXT-RT-008: reads the context of the token user, not the connection', async () => {
    mockExtensionService.getContext.mockResolvedValue({ userId: 1, username: 'sam', trips: [] });

    const { res } = await call(browserExtensionController.getContext, extensionRequest());

    expect(mockExtensionService.getContext).toHaveBeenCalledWith(1);
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { userId: 1, username: 'sam', trips: [] },
    });
  });

  // Read as text: importing index.ts would start the server.
  it('BEXT-RT-009: is mounted ahead of every bare /api router', () => {
    const source = readFileSync(join(__dirname, '../../index.ts'), 'utf-8');
    expect(source).toMatch(
      /^import browserExtensionRoutes from '\.\/routes\/browserExtension\.routes';/m
    );

    const mounted = source.search(
      /^app\.use\('\/api\/browser-extension', browserExtensionRoutes\);/m
    );
    const bareRouters = [...source.matchAll(/^app\.use\('\/api', \w+Routes\);/gm)];

    expect(mounted).toBeGreaterThan(-1);
    expect(bareRouters.length).toBeGreaterThan(0);
    for (const router of bareRouters) expect(mounted).toBeLessThan(router.index);
  });
});
