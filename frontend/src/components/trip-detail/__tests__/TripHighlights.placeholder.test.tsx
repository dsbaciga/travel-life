/**
 * TripHighlights - photos kept while loading
 *
 * Test cases:
 * - THP-001: Changing the sort order keeps the gallery up while the new order loads
 * - THP-002: Switching trips never shows the previous trip's photos
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripHighlights from '../TripHighlights';
import { createMockPhoto } from '../../../test/fixtures';
import photoService from '../../../services/photo.service';
import collaborationService from '../../../services/collaboration.service';

vi.mock('../../PhotoGallery', () => ({
  default: ({
    photos,
    onSortChange,
  }: {
    photos: Array<{ id: number; caption?: string | null }>;
    onSortChange: (by: string, order: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onSortChange('date', 'desc')}>
        Newest first
      </button>
      {photos.map((p) => (
        <p key={p.id}>{p.caption}</p>
      ))}
    </div>
  ),
}));
vi.mock('../../../services/photo.service', () => {
  const mockService = { getPhotosByTrip: vi.fn() };
  return { photoService: mockService, default: mockService };
});
vi.mock('../../../services/collaboration.service', () => ({
  default: { getPermissionLevel: vi.fn() },
}));

const mockedService = vi.mocked(photoService);

function setup() {
  mockedService.getPhotosByTrip
    .mockResolvedValueOnce({
      photos: [createMockPhoto({ id: 5, caption: 'Sunrise' })],
      total: 1,
      hasMore: false,
    })
    .mockReturnValue(new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (tripId: number) => (
    <QueryClientProvider client={client}>
      <TripHighlights tripId={tripId} />
    </QueryClientProvider>
  );
  return { view, ...render(view(7)) };
}

describe('TripHighlights kept photos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(collaborationService.getPermissionLevel).mockResolvedValue({
      isOwner: true,
      permissionLevel: 'admin',
    });
  });

  it('THP-001: keeps the photos while the other sort order loads', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Newest first' }));

    await waitFor(() => expect(mockedService.getPhotosByTrip).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Sunrise')).toBeInTheDocument();
  });

  it('THP-002: does not carry them to another trip', async () => {
    const { view, rerender } = setup();
    await screen.findByText('Sunrise');

    rerender(view(8));

    await waitFor(() => expect(mockedService.getPhotosByTrip).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Sunrise')).not.toBeInTheDocument();
  });
});
