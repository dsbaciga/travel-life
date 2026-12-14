import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('axios');
jest.mock('../_shared/userSettings', () => ({
  getUserIntegrations: jest.fn(),
}));

import axios from 'axios';
import { getUserIntegrations } from '../_shared/userSettings';
import { encryptSecret } from '../../security/encryption';
import googleMapTilesService from '../googleMapTiles.service';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedGetIntegrations = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;

describe('googleMapTilesService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    googleMapTilesService._clearCacheForTesting();
    mockedGetIntegrations.mockResolvedValue({
      googleMapsApiKey: encryptSecret('gm-test-key'),
    } as never);
  });

  it('rejects out-of-range tile coordinates with 400', async () => {
    await expect(googleMapTilesService.getTile(1, 'roadmap', 'light', 2, 4, 0)).rejects.toThrow(
      /Invalid tile coordinates/i
    );
    await expect(googleMapTilesService.getTile(1, 'roadmap', 'light', 23, 0, 0)).rejects.toThrow(
      /Invalid tile coordinates/i
    );
    await expect(googleMapTilesService.getTile(1, 'roadmap', 'light', 2, -1, 0)).rejects.toThrow(
      /Invalid tile coordinates/i
    );
  });

  it('includes layerTypes: ["layerRoadmap"] for terrain sessions', async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: { session: 'sess-terrain', expiry: String(Math.floor(Date.now() / 1000) + 86400) },
    } as never);
    mockedAxios.get.mockResolvedValueOnce({
      data: Buffer.from('png-bytes'),
      headers: { 'content-type': 'image/png' },
    } as never);

    const tile = await googleMapTilesService.getTile(1, 'terrain', 'light', 5, 10, 12);
    expect(tile.contentType).toBe('image/png');
    expect(mockedAxios.post).toHaveBeenCalledWith(
      'https://tile.googleapis.com/v1/createSession',
      expect.objectContaining({
        mapType: 'terrain',
        layerTypes: ['layerRoadmap'],
      }),
      expect.anything()
    );
  });

  it('deduplicates concurrent createSession calls on a cold cache', async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: { session: 'sess-shared', expiry: String(Math.floor(Date.now() / 1000) + 86400) },
    } as never);
    mockedAxios.get.mockResolvedValue({
      data: Buffer.from('tile'),
      headers: { 'content-type': 'image/png' },
    } as never);

    await Promise.all([
      googleMapTilesService.getTile(1, 'roadmap', 'dark', 4, 1, 2),
      googleMapTilesService.getTile(1, 'roadmap', 'dark', 4, 2, 2),
      googleMapTilesService.getTile(1, 'roadmap', 'dark', 4, 3, 2),
    ]);

    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    expect(mockedAxios.get).toHaveBeenCalledTimes(3);
  });

  it('sanitizes unexpected upstream Content-Type to image/png', async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: { session: 'sess-1', expiry: String(Math.floor(Date.now() / 1000) + 86400) },
    } as never);
    mockedAxios.get.mockResolvedValueOnce({
      data: Buffer.from('<svg/>'),
      headers: { 'content-type': 'image/svg+xml' },
    } as never);

    const tile = await googleMapTilesService.getTile(1, 'roadmap', 'light', 3, 1, 1);
    expect(tile.contentType).toBe('image/png');
  });

  it('probes all 4 Google APIs and classifies ok vs denied', async () => {
    mockedAxios.get.mockResolvedValueOnce({ data: { status: 'OK' } } as never);
    mockedAxios.post
      .mockResolvedValueOnce({ data: { places: [{ id: 'p1' }] } } as never) // Places ok
      .mockRejectedValueOnce(
        Object.assign(new Error('Forbidden'), {
          isAxiosError: true,
          response: { status: 403, data: { error: { message: 'Routes API not enabled' } } },
        })
      ) // Routes denied
      .mockResolvedValueOnce({ data: { session: 'sess-ok' } } as never); // Map Tiles ok
    mockedAxios.isAxiosError.mockReturnValue(true);

    const res = await googleMapTilesService.testApiKey(1, 'override-key');
    expect(res.geocoding).toBe('ok');
    expect(res.places).toBe('ok');
    expect(res.routes).toBe('denied');
    expect(res.mapTiles).toBe('ok');
  });
});
