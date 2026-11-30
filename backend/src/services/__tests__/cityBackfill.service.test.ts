/**
 * cityBackfill.service tests: address pass, reverse-geocode pass, rate limit, idempotence.
 */

jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../../config', () => ({
  __esModule: true,
  default: { cityBackfill: { enabled: true, url: 'https://nominatim.example/' } },
}));

const mockPrisma = {
  location: { findMany: jest.fn(), updateMany: jest.fn() },
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockGet = jest.fn();
jest.mock('axios', () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => mockGet(...args), isAxiosError: (e: unknown) => !!(e as { isAxiosError?: boolean })?.isAxiosError },
}));

import {
  fillCitiesFromAddresses,
  fillCitiesFromCoordinates,
  runCityBackfill,
  MIN_REQUEST_INTERVAL_MS,
} from '../cityBackfill.service';

/** findMany returns the rows once, then an empty page. */
const pages = (rows: unknown[]) => {
  mockPrisma.location.findMany.mockReset();
  mockPrisma.location.findMany.mockResolvedValueOnce(rows).mockResolvedValue([]);
};

describe('cityBackfill', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.location.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('fillCitiesFromAddresses', () => {
    it('stores the city parsed from the address, only where the city is still empty', async () => {
      pages([
        { id: 1, address: '12 Rue de Rivoli, 75001 Paris, France' },
        { id: 2, address: 'Eiffel Tower' },
      ]);

      const filled = await fillCitiesFromAddresses();

      expect(filled).toBe(1);
      expect(mockPrisma.location.updateMany).toHaveBeenCalledTimes(1);
      expect(mockPrisma.location.updateMany).toHaveBeenCalledWith({
        where: { id: 1, city: null },
        data: { city: 'Paris' },
      });
    });

    it('only selects places without a city that have an address', async () => {
      pages([]);
      await fillCitiesFromAddresses();
      expect(mockPrisma.location.findMany.mock.calls[0][0].where).toMatchObject({
        city: null,
        address: { not: null },
      });
    });
  });

  describe('fillCitiesFromCoordinates', () => {
    const sleep = jest.fn().mockResolvedValue(undefined);
    const row = (id: number) => ({ id, latitude: '48.85', longitude: '2.35' });

    beforeEach(() => sleep.mockClear());

    it('asks once per place with a generic User-Agent and stores the city', async () => {
      pages([row(1)]);
      mockGet.mockResolvedValue({ data: { address: { city: 'Paris' } } });

      const result = await fillCitiesFromCoordinates({ sleep });

      expect(result).toEqual({ fromCoordinates: 1, noCityFound: 0, stoppedOnError: false });
      const [url, options] = mockGet.mock.calls[0];
      expect(url).toBe('https://nominatim.example/reverse');
      expect(options.params).toMatchObject({ lat: 48.85, lon: 2.35, format: 'jsonv2', addressdetails: 1 });
      expect(options.headers['User-Agent']).toMatch(/^TravelLife\//);
      expect(mockPrisma.location.updateMany).toHaveBeenCalledWith({
        where: { id: 1, city: null },
        data: { city: 'Paris', cityLookedUpAt: expect.any(Date) },
      });
    });

    it('never asks for places that were already looked up', async () => {
      pages([]);
      await fillCitiesFromCoordinates({ sleep });
      expect(mockPrisma.location.findMany.mock.calls[0][0].where).toMatchObject({
        city: null,
        cityLookedUpAt: null,
        latitude: { not: null },
        longitude: { not: null },
      });
    });

    it('marks a place with no answer as looked up, so it is not asked again', async () => {
      pages([row(1)]);
      mockGet.mockResolvedValue({ data: { error: 'Unable to geocode' } });

      const result = await fillCitiesFromCoordinates({ sleep });

      expect(result.noCityFound).toBe(1);
      expect(mockPrisma.location.updateMany).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { cityLookedUpAt: expect.any(Date) },
      });
    });

    it('treats a 404 as no answer', async () => {
      pages([row(1)]);
      mockGet.mockRejectedValue({ isAxiosError: true, response: { status: 404 } });

      const result = await fillCitiesFromCoordinates({ sleep });

      expect(result).toMatchObject({ noCityFound: 1, stoppedOnError: false });
    });

    it('stops on a network error and marks nothing, so the next run retries', async () => {
      pages([row(1), row(2)]);
      mockGet.mockRejectedValue(new Error('ECONNRESET'));

      const result = await fillCitiesFromCoordinates({ sleep });

      expect(result.stoppedOnError).toBe(true);
      expect(mockGet).toHaveBeenCalledTimes(1);
      expect(mockPrisma.location.updateMany).not.toHaveBeenCalled();
    });

    it('waits so requests are at least a second apart', async () => {
      pages([row(1), row(2), row(3)]);
      mockGet.mockResolvedValue({ data: { address: { city: 'X' } } });

      await fillCitiesFromCoordinates({ sleep });

      expect(mockGet).toHaveBeenCalledTimes(3);
      // The first request is immediate; each later one waits out the rest of the interval
      expect(sleep).toHaveBeenCalledTimes(2);
      for (const [ms] of sleep.mock.calls) {
        expect(ms).toBeGreaterThan(MIN_REQUEST_INTERVAL_MS - 200);
        expect(ms).toBeLessThanOrEqual(MIN_REQUEST_INTERVAL_MS);
      }
      expect(MIN_REQUEST_INTERVAL_MS).toBeGreaterThanOrEqual(1000);
    });

    it('stops after the per-run cap', async () => {
      pages([row(1), row(2), row(3)]);
      mockGet.mockResolvedValue({ data: { address: { city: 'X' } } });

      await fillCitiesFromCoordinates({ sleep, maxLookups: 2 });

      expect(mockGet).toHaveBeenCalledTimes(2);
    });
  });

  describe('runCityBackfill', () => {
    it('runs both passes and reports the totals', async () => {
      mockPrisma.location.findMany.mockReset();
      mockPrisma.location.findMany
        .mockResolvedValueOnce([{ id: 1, address: 'Foo, Paris, France' }]) // address pass
        .mockResolvedValueOnce([]) // address pass, next page
        .mockResolvedValueOnce([]); // coordinates pass
      mockPrisma.location.findMany.mockResolvedValue([]);

      const result = await runCityBackfill({ sleep: async () => undefined });

      expect(result).toEqual({ fromAddress: 1, fromCoordinates: 0, noCityFound: 0, stoppedOnError: false });
    });

    it('does not start a second run while one is in progress', async () => {
      let release: () => void = () => undefined;
      mockPrisma.location.findMany.mockReset();
      mockPrisma.location.findMany.mockImplementationOnce(
        () => new Promise((resolve) => { release = () => resolve([]); })
      );
      mockPrisma.location.findMany.mockResolvedValue([]);

      const first = runCityBackfill({ sleep: async () => undefined });
      const second = await runCityBackfill({ sleep: async () => undefined });
      release();

      expect(second).toBeNull();
      await expect(first).resolves.not.toBeNull();
    });
  });
});
