/**
 * DayPhotoStrip - Relive photo strip
 *
 * Test cases:
 * - DPS-001: Immich thumbnails are fetched with the Bearer token and shown from a blob URL
 * - DPS-002: Local thumbnails are used directly, without an authenticated fetch
 * - DPS-003: Clicking a thumbnail opens the lightbox on that photo
 * - DPS-004: Photos are requested for the selected day in the trip timezone
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Photo } from '../../../types/photo';

const h = vi.hoisted(() => ({ getPhotosByDate: vi.fn() }));

vi.mock('../../../services/photo.service', () => ({
  default: { getPhotosByDate: h.getPhotosByDate },
}));
vi.mock('../../../lib/axios', () => ({ getAccessToken: () => 'test-token', default: {} }));
vi.mock('../../PhotoLightbox', () => ({
  default: ({ photo, getPhotoUrl }: { photo: Photo; getPhotoUrl: (p: Photo) => string | null }) => (
    <div data-testid="lightbox" data-photo-id={photo.id} data-url={getPhotoUrl(photo) ?? ''} />
  ),
}));

import DayPhotoStrip from '../DayPhotoStrip';

const photo = (over: Partial<Photo>): Photo =>
  ({
    id: 1,
    tripId: 5,
    source: 'local',
    mediaType: 'image',
    localPath: '/uploads/photos/a.jpg',
    thumbnailPath: '/uploads/thumbs/a.jpg',
    takenAt: '2026-10-14T03:00:00.000Z',
    caption: null,
    ...over,
  }) as Photo;

function renderStrip(dayKey = '2026-10-14') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DayPhotoStrip tripId={5} dayKey={dayKey} tripTimezone="UTC" onOpenPhotos={vi.fn()} />
    </QueryClientProvider>
  );
}

describe('DayPhotoStrip', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue({ ok: true, blob: async () => new Blob(['x']) });
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn(() => 'blob:immich-thumb');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('DPS-001: loads Immich thumbnails with the Bearer token', async () => {
    h.getPhotosByDate.mockResolvedValue({
      photos: [
        photo({
          id: 2,
          source: 'immich',
          localPath: null,
          thumbnailPath: '/api/immich/assets/abc/thumbnail',
        }),
      ],
      hasMore: false,
    });
    renderStrip();

    const img = await screen.findByRole('img');
    await waitFor(() => expect(img).toHaveAttribute('src', 'blob:immich-thumb'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/immich/assets/abc/thumbnail');
    expect(fetchMock.mock.calls[0][1]).toEqual({ headers: { Authorization: 'Bearer test-token' } });
  });

  it('DPS-002: uses local thumbnails directly', async () => {
    h.getPhotosByDate.mockResolvedValue({ photos: [photo({})], hasMore: false });
    renderStrip();

    const img = await screen.findByRole('img');
    expect(img.getAttribute('src')).toContain('/uploads/thumbs/a.jpg');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('DPS-003: opens the lightbox on the clicked photo', async () => {
    h.getPhotosByDate.mockResolvedValue({
      photos: [photo({ id: 1 }), photo({ id: 3, localPath: '/uploads/photos/c.jpg', thumbnailPath: '/uploads/thumbs/c.jpg' })],
      hasMore: false,
    });
    renderStrip();

    const buttons = await screen.findAllByTitle('View photo');
    fireEvent.click(buttons[1]);

    const lightbox = await screen.findByTestId('lightbox');
    expect(lightbox).toHaveAttribute('data-photo-id', '3');
    expect(lightbox.getAttribute('data-url')).toContain('/uploads/photos/c.jpg');
  });

  it('DPS-004: requests the selected day in the trip timezone', async () => {
    h.getPhotosByDate.mockResolvedValue({ photos: [photo({ id: 1 })], hasMore: false });
    renderStrip();

    expect(await screen.findByText('1 photo from this day')).toBeInTheDocument();
    expect(h.getPhotosByDate).toHaveBeenCalledWith(5, '2026-10-14', 'UTC');
  });
});
