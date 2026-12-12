/**
 * Link-preview page for public trip shares: escaping, the token gate and the cover image rule.
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';

jest.mock('@prisma/client', () => ({ Prisma: { Decimal: class {} } }));

import { mockPrismaClient, resetPrismaMocks } from '../../__tests__/mocks/prisma';

jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrismaClient }));

import shareService from '../share.service';
import { config } from '../../config';
import { shareController } from '../../controllers/share.controller';
import {
  escapeHtml,
  renderSharePreview,
  renderSharePreviewNotFound,
} from '../../http/sharePreviewPage';

const TOKEN = 'a'.repeat(64);
const origin = config.frontendUrl.replace(/\/+$/, '');

beforeEach(() => resetPrismaMocks());

describe('renderSharePreview', () => {
  const base = {
    title: 'Plain trip',
    startDate: '2026-08-03',
    endDate: '2026-08-12',
    pageUrl: `${origin}/share/${TOKEN}`,
    imageUrl: `${origin}/api/public/trips/${TOKEN}/photos/4/file`,
  };

  it('escapes every interpolated value, so a hostile title cannot break out of an attribute', () => {
    const html = renderSharePreview({
      ...base,
      title: `"><script>alert(1)</script><img src=x onerror='y'> & co`,
      pageUrl: `https://x.test/share/"><script>`,
      imageUrl: `https://x.test/a"onload="b`,
    });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('"><');
    expect(html).not.toContain(`onload="b`);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&amp; co');
  });

  it('is noindex and carries Open Graph and Twitter tags with the dates', () => {
    const html = renderSharePreview(base);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('property="og:title" content="Plain trip"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('Aug 3, 2026 to Aug 12, 2026');
    expect(html).toContain(`property="og:image" content="${base.imageUrl}"`);
  });

  it('leaves the image tags out when there is no image', () => {
    const html = renderSharePreview({ ...base, imageUrl: null });
    expect(html).not.toContain('og:image');
    expect(html).toContain('content="summary"');
  });

  it('escapeHtml covers the five special characters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('getSharePreview', () => {
  it('returns null when no enabled trip has the token (unknown, rotated and disabled alike)', async () => {
    (mockPrismaClient.trip.findFirst as jest.Mock<any>).mockResolvedValue(null);
    await expect(shareService.getSharePreview(TOKEN)).resolves.toBeNull();
    // The query itself requires shareEnabled, so a disabled trip cannot match.
    expect((mockPrismaClient.trip.findFirst as jest.Mock<any>).mock.calls[0][0].where).toEqual({
      shareToken: TOKEN,
      shareEnabled: true,
    });
  });

  it('exposes title, dates and a public-route image only', async () => {
    (mockPrismaClient.trip.findFirst as jest.Mock<any>).mockResolvedValue({
      title: 'Lisbon',
      startDate: new Date('2026-08-03T00:00:00Z'),
      endDate: new Date('2026-08-12T00:00:00Z'),
      coverPhoto: { id: 7, source: 'local', mediaType: 'image', localPath: '/uploads/photos/a.jpg' },
      photos: [{ id: 9 }],
    });
    const preview = await shareService.getSharePreview(TOKEN);
    expect(preview).toEqual({
      title: 'Lisbon',
      startDate: '2026-08-03',
      endDate: '2026-08-12',
      pageUrl: `${origin}/share/${TOKEN}`,
      imageUrl: `${origin}/api/public/trips/${TOKEN}/photos/7/file`,
    });
    expect(JSON.stringify(preview)).not.toContain('/uploads/');
  });

  it('skips an Immich cover and falls back to a local highlight, or to no image', async () => {
    const row = {
      title: 'T',
      startDate: null,
      endDate: null,
      coverPhoto: { id: 7, source: 'immich', mediaType: 'image', localPath: null },
      photos: [{ id: 9 }],
    };
    (mockPrismaClient.trip.findFirst as jest.Mock<any>).mockResolvedValueOnce(row);
    expect((await shareService.getSharePreview(TOKEN))?.imageUrl).toContain('/photos/9/file');

    (mockPrismaClient.trip.findFirst as jest.Mock<any>).mockResolvedValueOnce({ ...row, photos: [] });
    expect((await shareService.getSharePreview(TOKEN))?.imageUrl).toBeNull();
  });
});

describe('share preview endpoint', () => {
  const run = async (token: string) => {
    const res: any = {
      headers: {} as Record<string, string>,
      statusCode: 0,
      body: '',
      setHeader(k: string, v: string) {
        this.headers[k] = v;
      },
      status(c: number) {
        this.statusCode = c;
        return this;
      },
      send(b: string) {
        this.body = b;
        return this;
      },
    };
    await new Promise<void>((resolve) => {
      shareController.getSharePreview({ params: { token } } as any, res, ((e: unknown) => {
        if (e) throw e;
      }) as any);
      setImmediate(resolve);
    });
    return res;
  };

  it('answers unknown, malformed and disabled tokens with the identical 404 page', async () => {
    (mockPrismaClient.trip.findFirst as jest.Mock<any>).mockResolvedValue(null);
    const unknown = await run(TOKEN);
    const malformed = await run('not-a-token');
    expect(unknown.statusCode).toBe(404);
    expect(malformed.statusCode).toBe(404);
    expect(unknown.body).toBe(malformed.body);
    expect(unknown.body).toBe(renderSharePreviewNotFound());
    expect(unknown.headers['X-Robots-Tag']).toContain('noindex');
  });

  it('serves the preview with noindex headers for an enabled share', async () => {
    (mockPrismaClient.trip.findFirst as jest.Mock<any>).mockResolvedValue({
      title: 'Lisbon',
      startDate: null,
      endDate: null,
      coverPhoto: null,
      photos: [],
    });
    const res = await run(TOKEN);
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toContain('text/html');
    expect(res.body).toContain('og:title');
  });
});
