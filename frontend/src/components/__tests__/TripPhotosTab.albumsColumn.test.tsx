/**
 * TripPhotosTab albums column on phones
 *
 * Test cases:
 * - TPA-001: the albums column is hidden below lg (no empty panel on phones)
 * - TPA-002: the Albums button opens the dialog, also while albums are loading
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripPhotosTab from '../trip-detail/TripPhotosTab';
import { createMockTrip } from '../../test/fixtures';
import collaborationService from '../../services/collaboration.service';
import type { PhotoAlbum } from '../../types/photo';

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../PhotoGallery', () => ({ default: () => <div>gallery stub</div> }));
vi.mock('../AlbumSuggestions', () => ({ default: () => null }));
vi.mock('../AlbumModal', () => ({ default: () => null }));
vi.mock('../AddPhotosToAlbumModal', () => ({ default: () => null }));
vi.mock('../PhotoUpload', () => ({ default: () => null, PhotoUploadModal: () => null }));
vi.mock('../../services/trip.service', () => ({ default: { updateCoverPhoto: vi.fn() } }));
vi.mock('../../services/photo.service', () => {
  const svc = { getPhotosByTrip: vi.fn(), getUnsortedPhotosByTrip: vi.fn() };
  return { photoService: svc, default: svc };
});
vi.mock('../../services/collaboration.service', () => ({
  default: { getPermissionLevel: vi.fn() },
}));

const albums = [
  { id: 1, name: 'Kyoto', _count: { photoAssignments: 4 }, coverPhoto: null },
] as unknown as PhotoAlbum[];

function renderTab(areAlbumsLoading: boolean) {
  const props = {
    trip: createMockTrip({ id: 11 }),
    albums,
    areAlbumsLoading,
    totalPhotosCount: 3,
    unsortedPhotosCount: 0,
    selectedAlbumId: null,
    onSelectAlbum: vi.fn(),
    filteredPhotos: [],
    photosPagination: { loadInitial: vi.fn(), total: 3, totalPages: 1 },
    unsortedPagination: { loadInitial: vi.fn(), total: 0, totalPages: 0 },
    albumPhotosPagination: { loadInitial: vi.fn(), total: 0, totalPages: 0 },
    onPhotoSortChange: vi.fn(),
    initialSortBy: 'date',
    initialSortOrder: 'desc',
    existingImmichAssetIds: new Set<string>(),
    onRefreshImmichAssetIds: vi.fn(async () => {}),
    confirm: vi.fn(async () => true),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- partial pagination stubs */}
        <TripPhotosTab {...(props as any)} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

describe('TripPhotosTab albums column', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(collaborationService.getPermissionLevel).mockResolvedValue({
      isOwner: true,
      permissionLevel: 'admin',
    });
  });

  it('TPA-001: the column is hidden below lg and shown from lg', async () => {
    renderTab(false);
    const column = await screen.findByTestId('albums-column');
    expect(column.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(column.className).toContain('lg:block');
  });

  it.each([false, true])('TPA-002: Albums button opens the dialog (loading=%s)', async (loading) => {
    const user = userEvent.setup();
    renderTab(loading);
    await user.click(await screen.findByRole('button', { name: 'Albums' }));
    expect(await screen.findByRole('dialog', { name: 'Albums' })).toBeInTheDocument();
  });
});
