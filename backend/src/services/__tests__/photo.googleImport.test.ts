/**
 * importGooglePhotoFromFile against a real JPEG (generated with sharp) and the real exifr,
 * so the EXIF reference tags and the zone handling are exercised, not mocked.
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterAll } from '@jest/globals';
import fsSync from 'fs';
import os from 'os';
import path from 'path';

const uploadRoot = fsSync.mkdtempSync(path.join(os.tmpdir(), 'tl-gphotos-'));
process.env.UPLOAD_DIR = uploadRoot;

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: {
    photo: { create: jest.fn() },
    trip: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
  },
}));
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: jest.fn(),
  verifyEntityInTrip: jest.fn(),
  verifyEntityAccessWithPermission: jest.fn(),
}));
// Wrap the real exifr so the calls can be inspected while the parsing stays real
jest.mock('exifr', () => {
  const real = jest.requireActual('exifr') as { default?: Record<string, (...a: unknown[]) => unknown> };
  const impl = (real.default ?? real) as Record<string, (...a: unknown[]) => unknown>;
  return {
    __esModule: true,
    default: {
      gps: jest.fn((...a: unknown[]) => impl.gps(...a)),
      parse: jest.fn((...a: unknown[]) => impl.parse(...a)),
    },
  };
});
jest.mock(
  'file-type',
  () => ({
    __esModule: true,
    fileTypeFromFile: jest.fn(async () => ({ mime: 'image/jpeg', ext: 'jpg' })),
  }),
  { virtual: true }
);

/* eslint-disable @typescript-eslint/no-require-imports */
const sharp = require('sharp') as typeof import('sharp');
const prisma = require('../../config/database').default as {
  photo: { create: jest.Mock };
  trip: { findUnique: jest.Mock };
  user: { findUnique: jest.Mock };
};
const exifr = require('exifr') as { default: { gps: jest.Mock; parse: jest.Mock } };
const photoService = require('../photo.service').default as typeof import('../photo.service').default;
/* eslint-enable @typescript-eslint/no-require-imports */

async function makeJpeg(
  name: string,
  exif: {
    date?: string;
    gps?: { latRef: string; lat: string; lonRef: string; lon: string };
  }
): Promise<string> {
  const file = path.join(uploadRoot, name);
  await sharp({ create: { width: 32, height: 32, channels: 3, background: '#888888' } })
    .withExif({
      IFD0: { Make: 'Test' },
      ...(exif.date ? { IFD2: { DateTimeOriginal: exif.date } } : {}),
      ...(exif.gps
        ? {
            IFD3: {
              GPSLatitudeRef: exif.gps.latRef,
              GPSLatitude: exif.gps.lat,
              GPSLongitudeRef: exif.gps.lonRef,
              GPSLongitude: exif.gps.lon,
            },
          }
        : {}),
    })
    .jpeg()
    .toFile(file);
  return file;
}

describe('photoService.importGooglePhotoFromFile', () => {
  beforeAll(() => {
    fsSync.mkdirSync(uploadRoot, { recursive: true });
  });

  afterAll(() => {
    fsSync.rmSync(uploadRoot, { recursive: true, force: true });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.trip.findUnique.mockResolvedValue({ timezone: 'Asia/Tokyo' });
    prisma.user.findUnique.mockResolvedValue({ timezone: 'America/New_York' });
    prisma.photo.create.mockImplementation(async (args: unknown) => ({
      id: 1,
      ...(args as { data: Record<string, unknown> }).data,
    }));
  });

  it('stores the import as a local photo that remembers its Google Photos id', async () => {
    const file = await makeJpeg('plain.jpg', {});
    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-1',
    })) as unknown as { source: string; googlePhotosId: string; localPath: string };

    expect(photo.source).toBe('local');
    expect(photo.googlePhotosId).toBe('gp-1');
    expect(photo.localPath).toMatch(/^\/uploads\/photos\//);
  });

  it('prefers Google createTime over EXIF, which has no zone', async () => {
    const file = await makeJpeg('dated.jpg', { date: '2026:07:01 23:30:00' });
    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-2',
      takenAt: '2026-07-01T05:00:00Z',
    })) as unknown as { takenAt: Date };

    expect(photo.takenAt.toISOString()).toBe('2026-07-01T05:00:00.000Z');
  });

  it('reads EXIF as local time in the trip zone when createTime is missing', async () => {
    const file = await makeJpeg('exif-only.jpg', { date: '2026:07:01 23:30:00' });
    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-3',
      takenAt: null,
    })) as unknown as { takenAt: Date };

    // 23:30 in Tokyo (UTC+9) is 14:30 UTC the same day
    expect(photo.takenAt.toISOString()).toBe('2026-07-01T14:30:00.000Z');
  });

  it('falls back to the user zone, then UTC, when the trip has no zone', async () => {
    prisma.trip.findUnique.mockResolvedValue({ timezone: null });
    const file = await makeJpeg('exif-user.jpg', { date: '2026:07:01 23:30:00' });
    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-4',
    })) as unknown as { takenAt: Date };

    // 23:30 in New York (UTC-4 in July)
    expect(photo.takenAt.toISOString()).toBe('2026-07-02T03:30:00.000Z');
  });

  it('ignores an invalid createTime and uses EXIF instead', async () => {
    const file = await makeJpeg('bad-create.jpg', { date: '2026:07:01 23:30:00' });
    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-5',
      takenAt: 'not-a-date',
    })) as unknown as { takenAt: Date };

    expect(photo.takenAt.toISOString()).toBe('2026-07-01T14:30:00.000Z');
  });

  it('keeps west and south GPS coordinates negative', async () => {
    const file = await makeJpeg('gps.jpg', {
      gps: { latRef: 'S', lat: '33/1 51/1 0/1', lonRef: 'W', lon: '73/1 58/1 48/1' },
    });
    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-6',
    })) as unknown as { latitude: number; longitude: number };

    expect(Number(photo.latitude)).toBeCloseTo(-33.85, 4);
    expect(Number(photo.longitude)).toBeCloseTo(-73.98, 4);
  });

  it('never hands exifr a file path, only a Buffer (exifr cannot open paths on Node 26)', async () => {
    const gpsSpy = exifr.default.gps;
    const parseSpy = exifr.default.parse;
    gpsSpy.mockClear();
    parseSpy.mockClear();
    const file = await makeJpeg('buffer-only.jpg', {
      date: '2026:07:01 23:30:00',
      gps: { latRef: 'N', lat: '10/1 0/1 0/1', lonRef: 'E', lon: '20/1 0/1 0/1' },
    });

    await photoService.importGooglePhotoFromFile(1, file, { tripId: 5, googlePhotosId: 'gp-buf' });

    expect(gpsSpy).toHaveBeenCalled();
    expect(parseSpy).toHaveBeenCalled();
    for (const call of [...gpsSpy.mock.calls, ...parseSpy.mock.calls]) {
      expect(typeof call[0]).not.toBe('string');
      expect(Buffer.isBuffer(call[0])).toBe(true);
    }
  });

  it('still finds date and location in a file far larger than the read limit, passing exifr a bounded Buffer', async () => {
    const LIMIT = 16 * 1024 * 1024;
    const file = await makeJpeg('padded.jpg', {
      date: '2026:07:01 23:30:00',
      gps: { latRef: 'S', lat: '33/1 51/1 0/1', lonRef: 'W', lon: '73/1 58/1 48/1' },
    });
    // Trailing bytes after the image end; the metadata stays at the start
    fsSync.appendFileSync(file, Buffer.alloc(LIMIT + 4 * 1024 * 1024));
    exifr.default.gps.mockClear();
    exifr.default.parse.mockClear();

    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-big',
    })) as unknown as { takenAt: Date; latitude: number; longitude: number };

    expect(photo.takenAt.toISOString()).toBe('2026-07-01T14:30:00.000Z');
    expect(Number(photo.latitude)).toBeCloseTo(-33.85, 4);
    expect(Number(photo.longitude)).toBeCloseTo(-73.98, 4);
    const inputs = [...exifr.default.gps.mock.calls, ...exifr.default.parse.mock.calls].map((c) => c[0] as Buffer);
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      expect(Buffer.isBuffer(input)).toBe(true);
      expect(input.length).toBeLessThanOrEqual(LIMIT);
    }
    // One read shared by gps and parse
    expect(exifr.default.gps.mock.calls[0][0]).toBe(exifr.default.parse.mock.calls[0][0]);
  });

  it('does not fail the import when exifr cannot make sense of the bytes', async () => {
    const file = await makeJpeg('garbage-exif.jpg', {});
    exifr.default.gps.mockRejectedValueOnce(new Error('Unknown file format'));

    const photo = (await photoService.importGooglePhotoFromFile(1, file, {
      tripId: 5,
      googlePhotosId: 'gp-garbage',
    })) as unknown as { latitude: number | null; takenAt: Date | null };

    expect(photo.latitude).toBeNull();
    expect(photo.takenAt).toBeNull();
  });

  it('closes the file handle when reading fails, and the import still succeeds', async () => {
    const file = await makeJpeg('read-fails.jpg', { date: '2026:07:01 23:30:00' });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsp = require('fs/promises') as typeof import('fs/promises');
    const realOpen = fsp.open.bind(fsp);
    let closed = 0;
    const spy = jest.spyOn(fsp, 'open').mockImplementation((async (...args: Parameters<typeof fsp.open>) => {
      const real = await realOpen(...args);
      return {
        stat: () => real.stat(),
        read: async () => {
          throw new Error('disk error');
        },
        close: async () => {
          closed += 1;
          await real.close();
        },
      };
    }) as unknown as typeof fsp.open);

    try {
      const photo = (await photoService.importGooglePhotoFromFile(1, file, {
        tripId: 5,
        googlePhotosId: 'gp-readfail',
      })) as unknown as { takenAt: Date | null };
      expect(photo.takenAt).toBeNull();
      expect(closed).toBeGreaterThanOrEqual(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('removes the stored files and rethrows when the insert fails', async () => {
    const file = await makeJpeg('dup.jpg', {});
    const duplicate = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
    prisma.photo.create.mockRejectedValue(duplicate);

    await expect(
      photoService.importGooglePhotoFromFile(1, file, { tripId: 5, googlePhotosId: 'gp-7' })
    ).rejects.toMatchObject({ code: 'P2002' });

    const stored = fsSync.existsSync(path.join(uploadRoot, 'photos'))
      ? fsSync.readdirSync(path.join(uploadRoot, 'photos'))
      : [];
    expect(stored.filter((f) => f.endsWith('.jpg')).length).toBe(
      // earlier tests in this file stored 10 photos; the failed one must add none
      10
    );
  });
});
