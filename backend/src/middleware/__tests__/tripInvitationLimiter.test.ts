import { jest, describe, it, expect, afterEach } from '@jest/globals';
import express, { Request, Response, NextFunction } from 'express';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * The trip invitation limiter is per user (after authenticate), so one account cannot use the
 * server's mail as a relay and another account is unaffected.
 */
describe('tripInvitationLimiter', () => {
  jest.setTimeout(30000);
  let server: Server | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = undefined;
    delete process.env.TRIP_INVITATION_RATE_LIMIT_MAX;
  });

  const start = async () => {
    process.env.TRIP_INVITATION_RATE_LIMIT_MAX = '2';
    let limiter!: express.RequestHandler;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      limiter = require('../rateLimit').tripInvitationLimiter;
    });
    const app = express();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      (req as Request & { user?: { userId: number } }).user = { userId: Number(req.headers['x-user']) };
      next();
    });
    app.post('/invite', limiter, (_req, res) => res.json({ ok: true }));
    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    const port = (server!.address() as AddressInfo).port;
    return (user: number) =>
      fetch(`http://127.0.0.1:${port}/invite`, { method: 'POST', headers: { 'x-user': String(user), Connection: 'close' } });
  };

  it('stops one user after the limit without affecting another user', async () => {
    const post = await start();
    expect((await post(1)).status).toBe(200);
    expect((await post(1)).status).toBe(200);
    expect((await post(1)).status).toBe(429);
    expect((await post(2)).status).toBe(200);
  });
});
