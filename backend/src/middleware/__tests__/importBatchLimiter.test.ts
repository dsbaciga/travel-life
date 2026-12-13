import { jest, describe, it, expect, afterEach } from '@jest/globals';
import express, { Request, Response, NextFunction } from 'express';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * Import batches have their own per-user allowance: a large import is far more than the 30 an
 * hour that weather and flight refreshes get, and it must not use that allowance up.
 */
describe('importBatchLimiter', () => {
  jest.setTimeout(30000);
  let server: Server | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = undefined;
    delete process.env.IMPORT_BATCH_RATE_LIMIT_MAX;
    delete process.env.EXTERNAL_API_RATE_LIMIT_MAX;
  });

  const start = async (importMax: string, externalMax: string) => {
    process.env.IMPORT_BATCH_RATE_LIMIT_MAX = importMax;
    process.env.EXTERNAL_API_RATE_LIMIT_MAX = externalMax;
    let limiters!: { importBatchLimiter: express.RequestHandler; externalApiLimiter: express.RequestHandler };
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      limiters = require('../rateLimit');
    });
    const app = express();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      (req as Request & { user?: { userId: number } }).user = { userId: Number(req.headers['x-user']) };
      next();
    });
    app.post('/import', limiters.importBatchLimiter, (_req, res) => res.json({ ok: true }));
    app.post('/weather', limiters.externalApiLimiter, (_req, res) => res.json({ ok: true }));
    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    const port = (server!.address() as AddressInfo).port;
    return (path: string, user: number) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: 'POST',
        headers: { 'x-user': String(user), Connection: 'close' },
      });
  };

  it('lets more than 30 import batches through without using up the weather allowance', async () => {
    const post = await start('100', '30');
    for (let i = 0; i < 40; i++) {
      expect((await post('/import', 1)).status).toBe(200);
    }
    expect((await post('/weather', 1)).status).toBe(200);
  });

  it('still stops one user after the import limit, with a message about imports', async () => {
    const post = await start('3', '30');
    for (let i = 0; i < 3; i++) expect((await post('/import', 1)).status).toBe(200);
    const blocked = await post('/import', 1);
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { message: string }).message).toMatch(/imported/);
    expect((await post('/import', 2)).status).toBe(200);
  });
});
