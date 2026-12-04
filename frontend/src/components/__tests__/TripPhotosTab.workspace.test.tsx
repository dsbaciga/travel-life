/**
 * TripPhotosTab workspace: view switcher, Add photos dialog, page-wide drop.
 *
 * Test cases:
 * - TPW-001: four view tabs render with tab semantics and switch panels
 * - TPW-002: a ?photo= deep link returns the view to Gallery
 * - TPW-003: Add photos opens the upload dialog
 * - TPW-004: a drop anywhere on the tab stages the files in the dialog
 * - TPW-005: view-only collaborators get no Add photos button
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import TripPhotosTab from '../trip-detail/TripPhotosTab';
import { createMockTrip } from '../../test/fixtures';
import collaborationService from '../../services/collaboration.service';

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../PhotoGallery', () => ({
  default: ({ openPhotoId }: { openPhotoId?: number | null }) => (
    <div data-testid="gallery-stub">gallery {openPhotoId ?? 'none'}</div>
  ),
}));
vi.mock('../PhotoTimeline', () => ({ default: () => <div>timeline stub</div> }));
vi.mock('../PhotosMapView', () => ({ default: () => <div>map stub</div> }));
vi.mock('../trip-detail/TripHighlights', () => ({ default: () => <div>highlights stub</div> }));
vi.mock('../AlbumSuggestions', () => ({ default: () => null }));
vi.mock('../AlbumsSidebar', () => ({ default: () => <div>albums stub</div> }));
vi.mock('../AlbumModal', () => ({ default: () => null }));
vi.mock('../AddPhotosToAlbumModal', () => ({ default: () => null }));
vi.mock('../PhotoUpload', () => ({
  default: () => null,
  PhotoUploadModal: ({ initialFiles, onInitialFilesConsumed }: { initialFiles?: File[] | null; onInitialFilesConsumed?: () => void }) => {
    // Like the real form: copy the files into its own state, then say they were taken.
    const [staged, setStaged] = useState<string[]>([]);
    useEffect(() => {
      if (!initialFiles?.length) return;
      setStaged((prev) => [...prev, ...initialFiles.map((f) => f.name)]);
      onInitialFilesConsumed?.();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialFiles]);
    return (
      <div role="dialog" aria-label="Add photos">
        {staged.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
    );
  },
}));
vi.mock('../../services/trip.service', () => ({ default: { updateCoverPhoto: vi.fn() } }));
vi.mock('../../services/photo.service', () => {
  const svc = { getPhotosByTrip: vi.fn(), getUnsortedPhotosByTrip: vi.fn() };
  return { photoService: svc, default: svc };
});
vi.mock('../../services/collaboration.service', () => ({
  default: { getPermissionLevel: vi.fn() },
}));

const mockedCollab = vi.mocked(collaborationService);

const baseProps = {
  trip: createMockTrip({ id: 11 }),
  albums: [],
  areAlbumsLoading: false,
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

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>{children}</BrowserRouter>
    </QueryClientProvider>
  );
}

function tab(extra: Record<string, unknown> = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- partial pagination stubs
  return <TripPhotosTab {...(baseProps as any)} {...extra} />;
}

describe('TripPhotosTab workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedCollab.getPermissionLevel.mockResolvedValue({ isOwner: true, permissionLevel: 'admin' });
  });

  it('TPW-001: renders the four view tabs and swaps panels', async () => {
    const user = userEvent.setup();
    render(<Providers>{tab()}</Providers>);

    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Gallery', 'By day', 'Map', 'Highlights']);
    expect(screen.getByRole('tablist', { name: 'Photo view' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Gallery' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('gallery-stub')).toBeInTheDocument();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[0].id);

    await user.click(screen.getByRole('tab', { name: 'By day' }));
    expect(await screen.findByText('timeline stub')).toBeInTheDocument();
    expect(screen.queryByTestId('gallery-stub')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Map' }));
    expect(await screen.findByText('map stub')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Highlights' }));
    expect(await screen.findByText('highlights stub')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Highlights' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('tab', { name: 'Gallery' }));
    expect(await screen.findByTestId('gallery-stub')).toBeInTheDocument();
  });

  it('TPW-002: a ?photo= deep link returns the view to Gallery', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Providers>{tab()}</Providers>);
    await user.click(screen.getByRole('tab', { name: 'Highlights' }));
    expect(await screen.findByText('highlights stub')).toBeInTheDocument();

    rerender(<Providers>{tab({ openPhotoId: 7 })}</Providers>);

    expect(await screen.findByText('gallery 7')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Gallery' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('highlights stub')).not.toBeInTheDocument();
  });

  it('TPW-003: Add photos opens the upload dialog', async () => {
    const user = userEvent.setup();
    render(<Providers>{tab()}</Providers>);

    expect(screen.queryByRole('dialog', { name: 'Add photos' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Add photos' }));
    expect(await screen.findByRole('dialog', { name: 'Add photos' })).toBeInTheDocument();
  });

  it('TPW-004: a drop anywhere on the tab stages the files in the dialog', async () => {
    render(<Providers>{tab()}</Providers>);
    await screen.findByRole('button', { name: 'Add photos' });

    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    const overlay = await screen.findByText('Drop to add photos');
    const file = new File(['x'], 'beach.jpg', { type: 'image/jpeg' });
    fireEvent.drop(overlay, { dataTransfer: { files: [file] } });

    expect(await screen.findByRole('dialog', { name: 'Add photos' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('beach.jpg')).toBeInTheDocument());
  });

  it('TPW-005: view-only collaborators get no Add photos button or drop overlay', async () => {
    mockedCollab.getPermissionLevel.mockResolvedValue({ isOwner: false, permissionLevel: 'view' });
    render(<Providers>{tab()}</Providers>);
    await waitFor(() => expect(mockedCollab.getPermissionLevel).toHaveBeenCalled());

    expect(screen.queryByRole('button', { name: 'Add photos' })).not.toBeInTheDocument();
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    expect(screen.queryByText('Drop to add photos')).not.toBeInTheDocument();
  });
});
