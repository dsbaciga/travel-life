import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('axios');
jest.mock('../../config/database', () => ({
  __esModule: true,
  default: {
    photo: {
      findMany: jest.fn(),
    },
  },
}));
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: jest.fn(),
  verifyEntityInTrip: jest.fn(),
}));
jest.mock('../googlePhotosAuth.service', () => ({
  __esModule: true,
  default: {
    getValidAccessToken: jest.fn(),
  },
}));
jest.mock('../photo.service', () => ({
  __esModule: true,
  default: {
    importGooglePhotoFromFile: jest.fn(),
  },
}));

import axios from 'axios';
import prisma from '../../config/database';
import googlePhotosAuthService from '../googlePhotosAuth.service';
import googlePhotosService, { isAllowedGoogleMediaUrl } from '../googlePhotos.service';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedAuth = googlePhotosAuthService as jest.Mocked<typeof googlePhotosAuthService>;
const mockedPrisma = prisma as unknown as { photo: { findMany: jest.Mock } };

describe('googlePhotosService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAuth.getValidAccessToken.mockResolvedValue('valid-token');
  });

  describe('isAllowedGoogleMediaUrl', () => {
    it('allows https lh*.googleusercontent.com and video-downloads when permitted', () => {
      expect(isAllowedGoogleMediaUrl('https://lh3.googleusercontent.com/lr/abc123')).toBe(true);
      expect(isAllowedGoogleMediaUrl('https://video-downloads.googleusercontent.com/xyz', false)).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://video-downloads.googleusercontent.com/xyz', true)).toBe(true);
    });

    it('rejects non-https, tenant googleusercontent subdomains, ports, queries, and non-Google hosts', () => {
      expect(isAllowedGoogleMediaUrl('http://lh3.googleusercontent.com/abc')).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://foo.bc.googleusercontent.com/abc')).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://script.googleusercontent.com/abc')).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://lh3.googleusercontent.com:8443/abc')).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://lh3.googleusercontent.com/abc?foo=bar')).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://evil.example.com/googleusercontent.com')).toBe(false);
      expect(isAllowedGoogleMediaUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    });
  });

  it('rejects preview thumbnail requests for non-Google hosts without sending token', async () => {
    await expect(
      googlePhotosService.getPreviewThumbnail(1, 'https://attacker.example.com/steal')
    ).rejects.toThrow(/Invalid Google Photos media URL/i);
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it('skips already-imported Google Photos IDs during batch import', async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: {
        mediaItems: [
          {
            id: 'gp-existing',
            type: 'PHOTO',
            createTime: '2026-07-01T12:00:00Z',
            mediaFile: {
              baseUrl: 'https://lh3.googleusercontent.com/item1',
              mimeType: 'image/jpeg',
              filename: 'IMG_001.jpg',
            },
          },
        ],
      },
    } as never);
    mockedAxios.delete.mockResolvedValueOnce({ data: {} } as never);
    mockedPrisma.photo.findMany.mockResolvedValueOnce([{ googlePhotosId: 'gp-existing' }] as never);

    const result = await googlePhotosService.importPickedPhotosToTrip(1, {
      tripId: 42,
      sessionId: 'session-1',
    });

    expect(result.imported).toEqual([]);
    expect(result.skippedDuplicates).toBe(1);
    expect(result.failed).toEqual([]);
  });
});
