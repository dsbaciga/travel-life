/**
 * Place search goes straight to Nominatim unless the signed-in user turned Google on.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ directGet: vi.fn(), backendGet: vi.fn(), user: { current: null as unknown } }));

vi.mock('axios', () => ({ default: { get: h.directGet } }));
vi.mock('../../lib/axios', () => ({ default: { get: h.backendGet } }));
vi.mock('../../store/authStore', () => ({
  useAuthStore: { getState: () => ({ user: h.user.current }) },
}));

import geocodingService from '../geocoding.service';

const nominatimHit = [{ place_id: 1, display_name: 'Rome', lat: '41.9', lon: '12.5' }];

describe('geocodingService routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.directGet.mockResolvedValue({ data: nominatimHit });
  });

  it.each([
    ['signed out', null],
    ['signed in without Google', { id: 1, geocodingProvider: 'nominatim' }],
    ['signed in with no provider set', { id: 1 }],
  ])('%s: searches and reverse lookups never call the backend', async (_label, user) => {
    h.user.current = user;
    h.directGet.mockResolvedValueOnce({ data: nominatimHit }).mockResolvedValueOnce({ data: nominatimHit[0] });

    expect(await geocodingService.searchPlaces('Rome')).toEqual(nominatimHit);
    await geocodingService.reverseGeocode(41.9, 12.5);

    expect(h.backendGet).not.toHaveBeenCalled();
    expect(h.directGet).toHaveBeenCalledTimes(2);
    expect(h.directGet.mock.calls[0][0]).toBe('https://nominatim.openstreetmap.org/search');
  });

  it('uses the backend when the user turned Google on', async () => {
    h.user.current = { id: 1, geocodingProvider: 'google' };
    h.backendGet.mockResolvedValue({
      data: {
        results: [
          {
            placeId: 'g1',
            name: 'Rome',
            displayName: 'Rome, Italy',
            latitude: 41.9,
            longitude: 12.5,
            address: { countryCode: 'IT' },
            provider: 'google',
          },
        ],
      },
    });

    const results = await geocodingService.searchPlaces('Rome');

    expect(h.backendGet).toHaveBeenCalledWith('/geocoding/search', { params: { q: 'Rome', limit: 5 } });
    expect(results[0]).toMatchObject({ place_id: 'g1', lat: '41.9', address: { country_code: 'it' } });
    expect(h.directGet).not.toHaveBeenCalled();
  });

  it('falls back to Nominatim when the backend lookup fails', async () => {
    h.user.current = { id: 1, geocodingProvider: 'google' };
    h.backendGet.mockRejectedValue(new Error('down'));

    expect(await geocodingService.searchPlaces('Rome')).toEqual(nominatimHit);
    expect(h.directGet).toHaveBeenCalledTimes(1);
  });

  it('falls back to Nominatim when the backend answers 503 because its queue is busy', async () => {
    h.user.current = { id: 1, geocodingProvider: 'google' };
    h.backendGet.mockRejectedValue({ response: { status: 503, data: { message: 'Place search is busy right now.' } } });

    expect(await geocodingService.searchPlaces('Rome')).toEqual(nominatimHit);
    h.directGet.mockResolvedValueOnce({ data: nominatimHit[0] });
    expect(await geocodingService.reverseGeocode(41.9, 12.5)).toEqual(nominatimHit[0]);
    expect(h.directGet).toHaveBeenCalledTimes(2);
  });
});
