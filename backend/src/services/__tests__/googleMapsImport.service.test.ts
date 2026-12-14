import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: { location: { findMany: jest.fn() } },
}));
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: jest.fn(async () => undefined),
}));
jest.mock('../location.service', () => ({
  __esModule: true,
  default: { createLocation: jest.fn() },
}));
jest.mock('../geocoding.service', () => ({
  __esModule: true,
  ...(jest.requireActual('../geocoding.service') as object),
  default: { resolveGoogleMapsUrl: jest.fn(), searchPlaces: jest.fn() },
}));

import prisma from '../../config/database';
import locationService from '../location.service';
import geocodingService from '../geocoding.service';
import googleMapsImportService, {
  LOOKUP_BUDGET_MS,
  MAX_PLACES_PER_COMMIT,
  parseCsvRows,
  parseGoogleTakeoutFile,
} from '../googleMapsImport.service';

const mockFindMany = prisma.location.findMany as unknown as jest.Mock<(...a: unknown[]) => Promise<unknown>>;
const mockCreate = locationService.createLocation as unknown as jest.Mock<(...a: unknown[]) => Promise<unknown>>;
const mockResolve = geocodingService.resolveGoogleMapsUrl as unknown as jest.Mock<(...a: unknown[]) => Promise<unknown>>;
const mockSearch = geocodingService.searchPlaces as unknown as jest.Mock<(...a: unknown[]) => Promise<unknown>>;

describe('googleMapsImport.service parsers', () => {
  it('parses Google Takeout GeoJSON Saved Places.json', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-9.1393, 38.7223] },
          properties: {
            Title: 'Pastéis de Belém',
            'Google Maps URL': 'http://maps.google.com/?cid=12345',
            location: {
              name: 'Pastéis de Belém',
              address: 'R. de Belém 84 92, Lisboa',
              country_code: 'pt',
            },
            Comment: 'Best custard tarts',
          },
        },
      ],
    });

    const places = parseGoogleTakeoutFile(geojson, 'Saved Places.json');
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({
      name: 'Pastéis de Belém',
      address: 'R. de Belém 84 92, Lisboa',
      countryCode: 'PT',
      latitude: 38.7223,
      longitude: -9.1393,
      notes: 'Best custard tarts',
    });
  });

  it('parses Google Takeout Saved CSV list with quoted commas and extracts URL coordinates', () => {
    const csv = [
      'Title,Note,URL,Tags,Comment',
      '"Café Central, Vienna","Try the strudel","https://www.google.com/maps/place/Cafe+Central/@48.2104,16.3654,17z","",',
    ].join('\n');

    expect(parseCsvRows(csv)).toHaveLength(2);
    const places = parseGoogleTakeoutFile(csv, 'Favorites.csv');
    expect(places).toHaveLength(1);
    expect(places[0].name).toBe('Café Central, Vienna');
    expect(places[0].notes).toBe('Try the strudel');
    expect(places[0].latitude).toBeCloseTo(48.2104, 4);
    expect(places[0].longitude).toBeCloseTo(16.3654, 4);
  });
});

describe('Takeout JSON shapes', () => {
  it('parses the older properties.Location shape', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [0, 0] },
          properties: {
            Title: 'Old Title',
            'Google Maps URL': 'http://maps.google.com/?cid=1',
            Location: {
              'Business Name': 'Hotel Alfama',
              Address: 'Rua 1, Lisboa',
              'Country Code': 'pt',
              'Geo Coordinates': { Latitude: '38.7139', Longitude: '-9.1334' },
            },
          },
        },
      ],
    });
    const [place] = parseGoogleTakeoutFile(geojson, 'Saved Places.json');
    expect(place).toMatchObject({
      name: 'Hotel Alfama',
      address: 'Rua 1, Lisboa',
      countryCode: 'PT',
      latitude: 38.7139,
      longitude: -9.1334,
      googleMapsUrl: 'http://maps.google.com/?cid=1',
    });
  });

  it('treats 0,0 geometry without other coordinates as missing', () => {
    const geojson = JSON.stringify({
      features: [{ geometry: { coordinates: [0, 0] }, properties: { Title: 'Nowhere' } }],
    });
    const [place] = parseGoogleTakeoutFile(geojson, 'x.json');
    expect(place.latitude).toBeNull();
    expect(place.longitude).toBeNull();
  });
});

describe('googleMapsImportService', () => {
  const existing = (id: number, name: string, lat: number | null, lng: number | null, address: string | null = null) => ({
    id,
    name,
    address,
    googlePlaceId: null,
    latitude: lat,
    longitude: lng,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockFindMany.mockResolvedValue([]);
    let nextId = 100;
    mockCreate.mockImplementation(async () => ({ id: nextId++ }));
  });

  describe('previewTakeoutImport', () => {
    const file = (features: unknown[]) => JSON.stringify({ features });
    const feature = (name: string, lat: number, lng: number) => ({
      geometry: { coordinates: [lng, lat] },
      properties: { Title: name },
    });

    it('marks trip duplicates by name and distance, not by name alone', async () => {
      mockFindMany.mockResolvedValue([existing(1, 'Starbucks', 48.2104, 16.3654)]);
      const preview = await googleMapsImportService.previewTakeoutImport(
        1,
        5,
        file([feature('Starbucks', 48.2105, 16.3655), feature('Starbucks', 48.3, 16.5)]),
        'a.json'
      );
      expect(preview.places.map((p) => p.isDuplicate)).toEqual([true, false]);
      expect(preview.places[0].duplicateOf).toBe('trip');
      expect(preview.duplicateCount).toBe(1);
    });

    it('marks repeats inside the file', async () => {
      const preview = await googleMapsImportService.previewTakeoutImport(
        1,
        5,
        file([feature('Museum', 1, 1), feature('Museum', 1, 1), feature('Museum', 5, 5)]),
        'a.json'
      );
      expect(preview.places.map((p) => [p.isDuplicate, p.duplicateOf])).toEqual([
        [false, null],
        [true, 'file'],
        [false, null],
      ]);
    });
  });

  describe('commitTakeoutImport', () => {
    it('creates places through the location service with imports flagged to skip opening hours', async () => {
      const result = await googleMapsImportService.commitTakeoutImport(1, 5, [
        {
          name: ' Louvre ',
          address: 'Rue de Rivoli, Paris',
          countryCode: 'fr',
          latitude: 48.86,
          longitude: 2.33,
          notes: 'Go early',
          googlePlaceId: 'p1',
        },
      ]);

      expect(result).toMatchObject({ importedCount: 1, skippedDuplicates: 0, unresolvedCount: 0, failedCount: 0 });
      expect(mockCreate).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          tripId: 5,
          name: 'Louvre',
          address: 'Rue de Rivoli, Paris',
          latitude: 48.86,
          longitude: 2.33,
          notes: 'Go early',
          googlePlaceId: 'p1',
        }),
        { skipOpeningHoursLookup: true }
      );
    });

    it('skips duplicates by the shared rule and keeps other branches of a chain', async () => {
      mockFindMany.mockResolvedValue([existing(1, 'Starbucks', 48.2104, 16.3654)]);
      const result = await googleMapsImportService.commitTakeoutImport(1, 5, [
        { name: 'Starbucks', latitude: 48.2105, longitude: 16.3655 },
        { name: 'Starbucks', latitude: 48.3, longitude: 16.5 },
        { name: 'Starbucks', latitude: 48.3, longitude: 16.5 },
      ]);
      expect(result.importedCount).toBe(1);
      expect(result.skippedDuplicates).toBe(2);
    });

    it('rejects more places than one request allows', async () => {
      const places = Array.from({ length: MAX_PLACES_PER_COMMIT + 1 }, (_, i) => ({ name: `P${i}` }));
      await expect(googleMapsImportService.commitTakeoutImport(1, 5, places)).rejects.toThrow(/at most/);
    });

    it('looks up a missing location from the link and fills in city and country', async () => {
      mockResolve.mockResolvedValue({
        latitude: 41.14,
        longitude: -8.61,
        displayName: 'Porto, Portugal',
        googlePlaceId: 'gp',
        address: { city: 'Porto', countryCode: 'PT' },
      });
      const result = await googleMapsImportService.commitTakeoutImport(
        1,
        5,
        [{ name: 'Livraria', googleMapsUrl: 'https://maps.app.goo.gl/x' }],
        { resolveMissingCoordinates: true }
      );
      expect(result.unresolvedCount).toBe(0);
      expect(mockCreate).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          latitude: 41.14,
          longitude: -8.61,
          city: 'Porto',
          countryCode: 'PT',
          address: 'Porto, Portugal',
          googlePlaceId: 'gp',
        }),
        expect.anything()
      );
    });

    it('falls back to a name and address search, leaning towards the trip, when the link fails', async () => {
      mockFindMany.mockResolvedValue([
        existing(1, 'A', 10, 20),
        existing(2, 'B', 12, 22),
        existing(3, 'C', 14, 30),
      ]);
      mockResolve.mockRejectedValue(new Error('Paste a valid HTTPS Google Maps link.'));
      mockSearch.mockResolvedValue({
        results: [{ latitude: 12.1, longitude: 22.1, displayName: 'Found', address: {} }],
      });

      const result = await googleMapsImportService.commitTakeoutImport(
        1,
        5,
        [{ name: 'Cafe', address: '1 Main St', googleMapsUrl: 'http://maps.google.com/?cid=9' }],
        { resolveMissingCoordinates: true }
      );

      expect(mockSearch).toHaveBeenCalledWith(
        1,
        'Cafe, 1 Main St',
        expect.objectContaining({ limit: 1, biasLat: 12, biasLng: 22 })
      );
      expect(result.importedCount).toBe(1);
      expect(result.unresolvedCount).toBe(0);
    });

    it('drops a place whose lookup shows it is already on the trip', async () => {
      mockFindMany.mockResolvedValue([existing(1, 'Cafe', 12.1, 22.1)]);
      mockSearch.mockResolvedValue({ results: [{ latitude: 12.1001, longitude: 22.1001, displayName: 'x' }] });
      const result = await googleMapsImportService.commitTakeoutImport(1, 5, [{ name: 'Cafe', address: '1 Main' }], {
        resolveMissingCoordinates: true,
      });
      expect(result).toMatchObject({ importedCount: 0, skippedDuplicates: 1 });
    });

    it('counts places saved without a location', async () => {
      mockSearch.mockResolvedValue({ results: [] });
      const result = await googleMapsImportService.commitTakeoutImport(
        1,
        5,
        [{ name: 'Mystery' }, { name: 'Other', latitude: 1, longitude: 2 }],
        { resolveMissingCoordinates: true }
      );
      expect(result).toMatchObject({ importedCount: 2, unresolvedCount: 1 });
    });

    it('counts a place that could not be saved and keeps going', async () => {
      mockCreate.mockRejectedValueOnce(new Error('db down'));
      const result = await googleMapsImportService.commitTakeoutImport(1, 5, [
        { name: 'One', latitude: 1, longitude: 1 },
        { name: 'Two', latitude: 2, longitude: 2 },
      ]);
      expect(result).toMatchObject({ importedCount: 1, failedCount: 1 });
    });

    describe('same-named places without coordinates', () => {
      const starbucks = (n: number) => ({ name: 'Starbucks', googleMapsUrl: `https://maps.app.goo.gl/${n}` });
      const resolveTo = (lat: number, lng: number) => ({
        latitude: lat,
        longitude: lng,
        displayName: 'x',
        address: {},
      });

      it('imports two branches in one batch when the lookups tell them apart', async () => {
        mockResolve.mockResolvedValueOnce(resolveTo(10, 10)).mockResolvedValueOnce(resolveTo(20, 20));
        const result = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(1), starbucks(2)], {
          resolveMissingCoordinates: true,
        });
        expect(result).toMatchObject({ importedCount: 2, skippedDuplicates: 0 });
      });

      it('imports two branches in two batches', async () => {
        mockResolve.mockResolvedValueOnce(resolveTo(10, 10)).mockResolvedValueOnce(resolveTo(20, 20));
        const opts = { resolveMissingCoordinates: true };
        const first = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(1)], opts);
        // The database now holds the first branch, with coordinates but no link.
        mockFindMany.mockResolvedValue([existing(100, 'Starbucks', 10, 10)]);
        const second = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(2)], opts);
        expect(first.importedCount + second.importedCount).toBe(2);
        expect(second.skippedDuplicates).toBe(0);
      });

      it('still skips a true repeat once its lookup shows the same spot', async () => {
        mockResolve.mockResolvedValue(resolveTo(10, 10));
        const result = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(1), starbucks(2)], {
          resolveMissingCoordinates: true,
        });
        expect(result).toMatchObject({ importedCount: 1, skippedDuplicates: 1 });
      });

      it('skips a same-named place whose lookup finds nothing', async () => {
        mockFindMany.mockResolvedValue([existing(1, 'Starbucks', 10, 10)]);
        mockResolve.mockRejectedValue(new Error('no'));
        mockSearch.mockResolvedValue({ results: [] });
        const result = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(2)], {
          resolveMissingCoordinates: true,
        });
        expect(result).toMatchObject({ importedCount: 0, skippedDuplicates: 1 });
      });

      it('with lookups off, same name and differing links are kept apart, as in the preview', async () => {
        const result = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(1), starbucks(2)]);
        expect(result).toMatchObject({ importedCount: 2, skippedDuplicates: 0 });
      });

      it('hands the remaining time budget to the lookups as their maximum wait', async () => {
        mockResolve.mockResolvedValue(resolveTo(10, 10));
        await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(1)], {
          resolveMissingCoordinates: true,
        });
        const passed = mockResolve.mock.calls[0][2] as { maxWaitMs: number };
        expect(passed.maxWaitMs).toBeGreaterThan(0);
        expect(passed.maxWaitMs).toBeLessThanOrEqual(LOOKUP_BUDGET_MS);
      });

      it('leaves the place unresolved when the lookup is refused as busy', async () => {
        mockResolve.mockRejectedValue(new Error('busy'));
        mockSearch.mockRejectedValue(new Error('Place search is busy right now.'));
        const result = await googleMapsImportService.commitTakeoutImport(1, 5, [starbucks(1)], {
          resolveMissingCoordinates: true,
        });
        expect(result).toMatchObject({ importedCount: 1, unresolvedCount: 1 });
      });
    });

    describe('lookup time budget', () => {
      beforeEach(() => {
        jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
      });
      afterEach(() => {
        jest.useRealTimers();
      });

      it('saves the rest without a location once the lookup budget is spent', async () => {
        mockSearch.mockImplementation(async () => {
          jest.setSystemTime(Date.now() + LOOKUP_BUDGET_MS + 1000);
          return { results: [{ latitude: 1, longitude: 1, displayName: 'x' }] };
        });
        const result = await googleMapsImportService.commitTakeoutImport(
          1,
          5,
          [{ name: 'First' }, { name: 'Second' }, { name: 'Third' }],
          { resolveMissingCoordinates: true }
        );
        expect(mockSearch).toHaveBeenCalledTimes(1);
        expect(result).toMatchObject({ importedCount: 3, unresolvedCount: 2 });
      });
    });
  });

  describe('findDuplicateOnTrip', () => {
    it('returns the place already on the trip', async () => {
      mockFindMany.mockResolvedValue([existing(7, 'Louvre', 48.86, 2.33)]);
      expect(
        await googleMapsImportService.findDuplicateOnTrip(1, 5, { name: 'louvre', latitude: 48.8601, longitude: 2.3301 })
      ).toEqual({ id: 7, name: 'Louvre' });
      expect(await googleMapsImportService.findDuplicateOnTrip(1, 5, { name: 'Orsay' })).toBeNull();
    });
  });
});
