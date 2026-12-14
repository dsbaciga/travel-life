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
import photoService from '../photo.service';
import googlePhotosService, { isAllowedGoogleMediaUrl } from '../googlePhotos.service';
import { AppError } from '../../errors/errors';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedAuth = googlePhotosAuthService as jest.Mocked<typeof googlePhotosAuthService>;
const mockedPhotoService = photoService as unknown as { importGooglePhotoFromFile: jest.Mock };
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
    mockedPrisma.photo.findMany.mockResolvedValueOnce([{ googlePhotosId: 'gp-existing' }] as never);

    const result = await googlePhotosService.importPickedPhotosToTrip(1, {
      tripId: 42,
      sessionId: 'session-1',
    });

    expect(result.imported).toEqual([]);
    expect(result.skippedDuplicates).toBe(1);
    expect(result.failed).toEqual([]);
  });
  describe('import batches', () => {
    const pickedItem = (id: string) => ({
      id,
      type: 'PHOTO',
      createTime: '2026-07-01T12:00:00Z',
      mediaFile: {
        baseUrl: `https://lh3.googleusercontent.com/${id}`,
        mimeType: 'image/jpeg',
        filename: `${id}.jpg`,
      },
    });

    beforeEach(() => {
      mockedAxios.get.mockImplementation(async (url: string) => {
        if (url.includes('/mediaItems')) {
          return { data: { mediaItems: [pickedItem('a'), pickedItem('b')] } };
        }
        // Media download: a stream that ends immediately
        const { Readable } = await import('stream');
        return { status: 200, headers: {}, data: Readable.from([Buffer.from('x')]) };
      });
      mockedPrisma.photo.findMany.mockResolvedValue([] as never);
    });

    it('does not end the picker session, so later batches can still use it', async () => {
      mockedPhotoService.importGooglePhotoFromFile.mockResolvedValue({ id: 1 });

      const result = await googlePhotosService.importPickedPhotosToTrip(1, {
        tripId: 42,
        sessionId: 'session-1',
        mediaItemIds: ['a', 'b'],
      });

      expect(result.imported).toHaveLength(2);
      expect(result.failed).toEqual([]);
      expect(mockedAxios.delete).not.toHaveBeenCalled();
    });

    it('counts a unique-constraint error as a skipped duplicate, not a failure', async () => {
      mockedPhotoService.importGooglePhotoFromFile
        .mockRejectedValueOnce(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }))
        .mockResolvedValueOnce({ id: 2 });

      const result = await googlePhotosService.importPickedPhotosToTrip(1, {
        tripId: 42,
        sessionId: 'session-1',
        mediaItemIds: ['a', 'b'],
      });

      expect(result.skippedDuplicates).toBe(1);
      expect(result.imported).toHaveLength(1);
      expect(result.failed).toEqual([]);
    });

    it('returns a fixed reason for unexpected errors and keeps AppError messages', async () => {
      mockedPhotoService.importGooglePhotoFromFile
        .mockRejectedValueOnce(new Error('ENOENT: /srv/uploads/secret/path'))
        .mockRejectedValueOnce(new AppError('Unsupported file format from Google Photos.', 400));

      const result = await googlePhotosService.importPickedPhotosToTrip(1, {
        tripId: 42,
        sessionId: 'session-1',
        mediaItemIds: ['a', 'b'],
      });

      const reasons = result.failed.map((f) => f.reason).sort();
      expect(reasons).toEqual([
        "Couldn't import this photo. Try again.",
        'Unsupported file format from Google Photos.',
      ]);
      expect(JSON.stringify(result)).not.toContain('/srv/uploads');
    });
  });
});
