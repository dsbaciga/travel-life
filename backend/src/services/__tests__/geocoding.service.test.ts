import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('axios');
jest.mock('../_shared/userSettings', () => ({
  getUserPreferences: jest.fn(),
  getUserIntegrations: jest.fn(),
}));
jest.mock('../../security/urlValidation', () => ({
  validateUrlNotInternal: jest.fn(),
}));

import axios from 'axios';
import { getUserIntegrations, getUserPreferences } from '../_shared/userSettings';
import { encryptSecret } from '../../security/encryption';
import geocodingService, { isGoogleMapsHost, parseGoogleMapsUrl } from '../geocoding.service';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedGetPrefs = getUserPreferences as jest.MockedFunction<typeof getUserPreferences>;
const mockedGetIntegrations = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;

describe('geocodingService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('isGoogleMapsHost', () => {
    it('accepts valid Google Maps domains and rejects lookalike attacker hosts', () => {
      expect(isGoogleMapsHost('maps.google.com')).toBe(true);
      expect(isGoogleMapsHost('www.google.co.uk')).toBe(true);
      expect(isGoogleMapsHost('maps.google.co.jp')).toBe(true);
      expect(isGoogleMapsHost('maps.app.goo.gl')).toBe(true);
      expect(isGoogleMapsHost('google.evil.com')).toBe(false);
      expect(isGoogleMapsHost('evilgoogle.com')).toBe(false);
    });
  });

  describe('parseGoogleMapsUrl', () => {
    it('extracts place name and exact pin coordinates (!3d/!4d) over viewport center', () => {
      const url =
        'https://www.google.com/maps/place/Eiffel+Tower/@48.858,2.290,15z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d48.8583701!4d2.2944813';
      const parsed = parseGoogleMapsUrl(url);
      expect(parsed.name).toBe('Eiffel Tower');
      expect(parsed.latitude).toBeCloseTo(48.8583701, 5);
      expect(parsed.longitude).toBeCloseTo(2.2944813, 5);
    });

    it('extracts @lat,lng when no pin coordinates exist', () => {
      const parsed = parseGoogleMapsUrl('https://www.google.com/maps/place/Louvre/@48.8606,2.3376,17z');
      expect(parsed.name).toBe('Louvre');
      expect(parsed.latitude).toBeCloseTo(48.8606, 4);
      expect(parsed.longitude).toBeCloseTo(2.3376, 4);
    });
  });

  it('uses Google Places API (New) when enabled and falls back to Nominatim on error', async () => {
    mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'google' } as never);
    mockedGetIntegrations.mockResolvedValue({ googleMapsApiKey: encryptSecret('gm-key') } as never);

    mockedAxios.post.mockResolvedValueOnce({
      data: {
        places: [
          {
            id: 'ChIJLU7jZClu5kcR4PcOOO6p3I0',
            displayName: { text: 'Eiffel Tower' },
            formattedAddress: 'Champ de Mars, Paris, France',
            location: { latitude: 48.8584, longitude: 2.2945 },
            addressComponents: [
              { longText: 'Paris', types: ['locality'] },
              { longText: 'France', shortText: 'FR', types: ['country'] },
            ],
          },
        ],
      },
    } as never);

    const res = await geocodingService.searchPlaces(1, 'Eiffel Tower');
    expect(res.provider).toBe('google');
    expect(res.fallbackUsed).toBe(false);
    expect(res.results[0].name).toBe('Eiffel Tower');
    expect(res.results[0].address?.city).toBe('Paris');
    expect(res.results[0].address?.countryCode).toBe('FR');

    // Now simulate Google failure -> Nominatim fallback
    mockedAxios.post.mockRejectedValueOnce(new Error('403 Forbidden'));
    mockedAxios.get.mockResolvedValueOnce({
      data: [
        {
          place_id: 99,
          display_name: 'Eiffel Tower, Paris, France',
          lat: '48.8584',
          lon: '2.2945',
          address: { city: 'Paris', country: 'France', country_code: 'fr' },
        },
      ],
    } as never);

    const fallbackRes = await geocodingService.searchPlaces(1, 'Eiffel Tower');
    expect(fallbackRes.provider).toBe('nominatim');
    expect(fallbackRes.fallbackUsed).toBe(true);
    expect(fallbackRes.results).toHaveLength(1);
  });
});
