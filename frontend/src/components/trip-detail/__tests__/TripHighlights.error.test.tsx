/**
 * TripHighlights - error state
 *
 * Test cases:
 * - THE-001: A failed load shows an alert with a "Try again" button
 * - THE-002: "Try again" fetches the highlights again and shows them
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripHighlights from '../TripHighlights';
import { createMockPhoto } from '../../../test/fixtures';
import photoService from '../../../services/photo.service';
import collaborationService from '../../../services/collaboration.service';

// The gallery is lazy-loaded; a light stand-in keeps this test about the error state
vi.mock('../../PhotoGallery', () => ({
  default: ({ photos }: { photos: Array<{ id: number; caption?: string | null }> }) => (
    <div>
      {photos.map((p) => (
        <button type="button" key={p.id}>
          {p.caption}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('../../../services/photo.service', () => {
  const mockService = {
    getPhotosByTrip: vi.fn(),
    getUnsortedPhotosByTrip: vi.fn(),
    getAlbumById: vi.fn(),
    updatePhoto: vi.fn(),
  };
  return { photoService: mockService, default: mockService };
});

vi.mock('../../../services/collaboration.service', () => ({
  default: { getPermissionLevel: vi.fn() },
}));

const mockedService = vi.mocked(photoService);
const mockedCollab = vi.mocked(collaborationService);

function renderHighlights() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <TripHighlights tripId={7} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

describe('TripHighlights error state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedCollab.getPermissionLevel.mockResolvedValue({ isOwner: true, permissionLevel: 'admin' });
  });

  it('THE-001: shows an alert with a Try again button when loading fails', async () => {
    mockedService.getPhotosByTrip.mockRejectedValue(new Error('network'));
    renderHighlights();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/couldn.t load your highlights/i);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('THE-002: Try again refetches the highlights', async () => {
    mockedService.getPhotosByTrip.mockRejectedValueOnce(new Error('network'));
    mockedService.getPhotosByTrip.mockResolvedValue({
      photos: [createMockPhoto({ id: 5, caption: 'Sunrise', thumbnailPath: '/t/5.jpg', isFavorite: true })],
      total: 1,
      hasMore: false,
    });
    renderHighlights();

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Sunrise' })).toBeInTheDocument();
    expect(mockedService.getPhotosByTrip).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
