/**
 * The Google tile and photo preview endpoints serve images to a frontend that may be on another
 * origin (ports 3000/5173 vs 5000). these private images load with the sign-in cookie, so they use same-site
 * (not same-origin, which blocks the dev ports, and not helmet's cross-origin).
 */
import { jest, describe, it, expect } from '@jest/globals';
import type { Request, Response } from 'express';

const mockGetTile = jest.fn<() => Promise<unknown>>();
const mockGetPreview = jest.fn<() => Promise<unknown>>();

jest.mock('../../services/googleMapTiles.service', () => ({
  __esModule: true,
  default: { getTile: () => mockGetTile() },
}));
jest.mock('../../services/googlePhotos.service', () => ({
  __esModule: true,
  default: { getPreviewThumbnail: () => mockGetPreview() },
}));
jest.mock('../../services/user.service', () => ({ __esModule: true, default: {} }));
jest.mock('../../services/geocoding.service', () => ({ __esModule: true, default: {} }));
jest.mock('../../services/googleMapsImport.service', () => ({ __esModule: true, default: {} }));
jest.mock('../../auth/controllerHelpers', () => ({ requireUserId: () => 1 }));

import { googleMapsController } from '../googleMaps.controller';
import { googlePhotosController } from '../googlePhotos.controller';

const run = async (
  handler: (req: Request, res: Response, next: (e?: unknown) => void) => void,
  req: Partial<Request>
) => {
  const headers: Record<string, string> = {};
  const res = {
    setHeader: (k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    },
    send: jest.fn(),
  } as unknown as Response;
  await new Promise<void>((resolve, reject) => {
    (res.send as jest.Mock).mockImplementation(() => resolve());
    handler(req as Request, res, (e) => reject(e));
  });
  return headers;
};

describe('Google image response headers', () => {
  it('sets same-site Cross-Origin-Resource-Policy on map tiles', async () => {
    mockGetTile.mockResolvedValue({ data: Buffer.from('x'), contentType: 'image/png' });
    const headers = await run(googleMapsController.getTile, {
      params: { mapType: 'roadmap', theme: 'light', z: '1', x: '0', y: '0' },
    } as never);
    expect(headers['content-type']).toBe('image/png');
    expect(headers['cross-origin-resource-policy']).toBe('same-site');
  });

  it('sets same-site Cross-Origin-Resource-Policy on photo previews', async () => {
    mockGetPreview.mockResolvedValue({ data: Buffer.from('x'), contentType: 'image/jpeg' });
    const headers = await run(googlePhotosController.getPreviewThumbnail, {
      query: { baseUrl: 'https://lh3.googleusercontent.com/abc' },
    } as never);
    expect(headers['content-type']).toBe('image/jpeg');
    expect(headers['cross-origin-resource-policy']).toBe('same-site');
  });
});
