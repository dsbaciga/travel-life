import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('axios');

import axios from 'axios';
import { calculateGoogleRoute, decodeEncodedPolyline } from '../googleRoutes.service';

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('googleRoutes.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('decodes a standard Google encoded polyline into [lon, lat] pairs', () => {
    // Classic Google polyline example: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
    const decoded = decodeEncodedPolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decoded).toHaveLength(3);
    expect(decoded[0][0]).toBeCloseTo(-120.2, 4);
    expect(decoded[0][1]).toBeCloseTo(38.5, 4);
    expect(decoded[1][0]).toBeCloseTo(-120.95, 4);
    expect(decoded[1][1]).toBeCloseTo(40.7, 4);
    expect(decoded[2][0]).toBeCloseTo(-126.453, 3);
    expect(decoded[2][1]).toBeCloseTo(43.252, 3);
  });

  it('calls Google Routes API v2 and converts distanceMeters/duration/polyline', async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        routes: [
          {
            distanceMeters: 12500,
            duration: '900s',
            polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC' },
          },
        ],
      },
    } as never);

    const route = await calculateGoogleRoute(
      'test-key',
      { latitude: 38.5, longitude: -120.2 },
      { latitude: 40.7, longitude: -120.95 },
      'driving-car'
    );

    expect(route.distance).toBeCloseTo(12.5, 4);
    expect(route.duration).toBeCloseTo(15, 4);
    expect(route.geometry).toHaveLength(2);
    expect(mockedAxios.post).toHaveBeenCalledWith(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      expect.objectContaining({ travelMode: 'DRIVE' }),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Goog-Api-Key': 'test-key' }),
      })
    );
  });
});
