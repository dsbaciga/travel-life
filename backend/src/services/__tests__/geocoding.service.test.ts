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
import { resetNominatimThrottle } from '../_shared/nominatimThrottle';
import { parseAcceptLanguage } from '../../http/acceptLanguage';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedGetPrefs = getUserPreferences as jest.MockedFunction<typeof getUserPreferences>;
const mockedGetIntegrations = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;

describe('geocodingService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetNominatimThrottle();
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

  describe('language, bias and pacing', () => {
    const nominatimHit = {
      data: [{ place_id: 1, display_name: 'Rome, Italy', lat: '41.9', lon: '12.5' }],
    };

    it('sends the validated Accept-Language to Nominatim', async () => {
      mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'nominatim' } as never);
      mockedGetIntegrations.mockResolvedValue({} as never);
      mockedAxios.get.mockResolvedValueOnce(nominatimHit as never);

      await geocodingService.searchPlaces(1, 'Rome', { language: parseAcceptLanguage('it-IT,it;q=0.9') });

      expect(mockedAxios.get).toHaveBeenCalledWith(
        expect.stringContaining('/search'),
        expect.objectContaining({
          headers: expect.objectContaining({ 'Accept-Language': 'it-IT,it;q=0.9' }),
        })
      );
    });

    it('sends no Accept-Language when none was given', async () => {
      mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'nominatim' } as never);
      mockedGetIntegrations.mockResolvedValue({} as never);
      mockedAxios.get.mockResolvedValueOnce(nominatimHit as never);

      await geocodingService.searchPlaces(1, 'Rome');

      const headers = (mockedAxios.get.mock.calls[0][1] as { headers: Record<string, string> }).headers;
      expect(headers).not.toHaveProperty('Accept-Language');
    });

    it('passes the language to Google as languageCode, and on to the Nominatim fallback', async () => {
      mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'google' } as never);
      mockedGetIntegrations.mockResolvedValue({ googleMapsApiKey: encryptSecret('gm-key') } as never);
      mockedAxios.post.mockRejectedValueOnce(new Error('boom'));
      mockedAxios.get.mockResolvedValueOnce(nominatimHit as never);

      await geocodingService.searchPlaces(1, 'Rome', { language: parseAcceptLanguage('fr-CA,fr;q=0.8') });

      expect(mockedAxios.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ languageCode: 'fr-CA' }),
        expect.anything()
      );
      expect(mockedAxios.get).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({ 'Accept-Language': 'fr-CA,fr;q=0.8' }),
        })
      );
    });

    it('passes the language to the Google reverse geocoder', async () => {
      mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'google' } as never);
      mockedGetIntegrations.mockResolvedValue({ googleMapsApiKey: encryptSecret('gm-key') } as never);
      mockedAxios.get.mockResolvedValueOnce({ data: { status: 'ZERO_RESULTS', results: [] } } as never);

      await geocodingService.reverseGeocode(1, 1, 2, { language: parseAcceptLanguage('de') });

      expect(mockedAxios.get).toHaveBeenCalledWith(
        expect.stringContaining('maps.googleapis.com'),
        expect.objectContaining({ params: expect.objectContaining({ language: 'de' }) })
      );
    });

    it('leans a Nominatim search towards a point without restricting it', async () => {
      mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'nominatim' } as never);
      mockedGetIntegrations.mockResolvedValue({} as never);
      mockedAxios.get.mockResolvedValueOnce(nominatimHit as never);

      await geocodingService.searchPlaces(1, 'Rome', { biasLat: 40, biasLng: 10 });

      const params = (mockedAxios.get.mock.calls[0][1] as { params: Record<string, unknown> }).params;
      expect(params.viewbox).toBe('9.5,40.5,10.5,39.5');
      expect(params.bounded).toBe(0);
    });

    it('answers 503 in plain words when the Nominatim queue is too long, without calling it', async () => {
      jest.useFakeTimers();
      try {
        mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'nominatim' } as never);
        mockedGetIntegrations.mockResolvedValue({} as never);
        mockedAxios.get.mockResolvedValue(nominatimHit as never);

        // Fill the queue past the maximum wait, then one more.
        const queued = Array.from({ length: 12 }, (_, i) =>
          geocodingService.searchPlaces(100 + i, 'Rome').catch((e) => e)
        );
        const refused = await geocodingService.searchPlaces(1, 'Rome').catch((e) => e);
        expect(refused).toMatchObject({ statusCode: 503, message: expect.stringContaining('busy') });

        await jest.advanceTimersByTimeAsync(20_000);
        await Promise.all(queued);
      } finally {
        jest.useRealTimers();
      }
    });

    it('spaces public Nominatim requests one second apart', async () => {
      jest.useFakeTimers();
      try {
        mockedGetPrefs.mockResolvedValue({ geocodingProvider: 'nominatim' } as never);
        mockedGetIntegrations.mockResolvedValue({} as never);
        mockedAxios.get.mockResolvedValue(nominatimHit as never);

        const first = geocodingService.searchPlaces(1, 'Rome');
        const second = geocodingService.searchPlaces(1, 'Milan');
        await jest.advanceTimersByTimeAsync(0);
        expect(mockedAxios.get).toHaveBeenCalledTimes(1);

        await jest.advanceTimersByTimeAsync(999);
        expect(mockedAxios.get).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(1);
        expect(mockedAxios.get).toHaveBeenCalledTimes(2);
        await Promise.all([first, second]);
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
