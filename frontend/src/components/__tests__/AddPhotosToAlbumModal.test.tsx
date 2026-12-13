/**
 * AddPhotosToAlbumModal
 *
 * Test cases:
 * - APA-001: A failed load shows the error with Try again, not "All photos are already in this album"
 * - APA-002: Try again reloads, and the photos appear
 * - APA-003: When everything is already in the album the empty message still shows
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ getPhotosByTrip: vi.fn(), addPhotosToAlbum: vi.fn() }));

vi.mock('../../services/photo.service', () => ({
  default: { getPhotosByTrip: h.getPhotosByTrip, addPhotosToAlbum: h.addPhotosToAlbum },
}));
vi.mock('../../lib/axios', () => ({ getAccessToken: () => null }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../ProgressiveImage', () => ({ default: () => <div /> }));

import AddPhotosToAlbumModal from '../AddPhotosToAlbumModal';

const photo = (id: number) => ({ id, source: 'local', thumbnailPath: null, caption: `Photo ${id}` });

const EXISTING = new Set<number>([1]);

function renderModal(existing: Set<number> = EXISTING) {
  return render(
    <AddPhotosToAlbumModal
      tripId={3}
      albumId={9}
      albumName="Beach"
      existingPhotoIds={existing}
      onClose={vi.fn()}
      onPhotosAdded={vi.fn()}
    />
  );
}

describe('AddPhotosToAlbumModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('APA-001: shows a load error with Try again, not the "already in this album" message', async () => {
    h.getPhotosByTrip.mockRejectedValue(new Error('offline'));
    renderModal();

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your photos");
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('All photos are already in this album.')).not.toBeInTheDocument();
  });

  it('APA-002: Try again reloads and shows the photos', async () => {
    h.getPhotosByTrip.mockRejectedValueOnce(new Error('offline'));
    h.getPhotosByTrip.mockResolvedValue({ photos: [photo(1), photo(2), photo(3)], total: 3, hasMore: false });
    renderModal();

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.getByText('0 of 2 selected')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(h.getPhotosByTrip).toHaveBeenCalledTimes(2);
  });

  it('APA-003: says so when every photo is already in the album', async () => {
    h.getPhotosByTrip.mockResolvedValue({ photos: [photo(1)], total: 1, hasMore: false });
    renderModal();

    expect(await screen.findByText('All photos are already in this album.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
