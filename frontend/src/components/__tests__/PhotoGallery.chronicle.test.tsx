import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import PhotoGallery from '../PhotoGallery';
import { createMockPhoto } from '../../test/fixtures';
import type { PhotoAlbum } from '../../types/photo';

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = '0px';
  readonly thresholds: ReadonlyArray<number> = [0];
  observe = vi.fn<(target: Element) => void>();
  unobserve = vi.fn<(target: Element) => void>();
  disconnect = vi.fn<() => void>();
  takeRecords = vi.fn<() => IntersectionObserverEntry[]>(() => []);
}
window.IntersectionObserver = MockIntersectionObserver;

vi.mock('../ProgressiveImage', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock('../../services/photo.service', () => {
  const mockService = {
    getPhotoById: vi.fn(),
    updatePhoto: vi.fn(),
    addPhotosToAlbum: vi.fn(),
    createAlbum: vi.fn(),
  };
  return { photoService: mockService, default: mockService };
});

const photos = [
  createMockPhoto({ id: 1, caption: 'Harbour at dusk', thumbnailPath: null, localPath: '/a.jpg' }),
  createMockPhoto({ id: 2, caption: 'Market stall', thumbnailPath: null, localPath: '/b.jpg' }),
];

const albums = [
  { id: 10, name: 'Food tour', _count: { photoAssignments: 3 } },
] as unknown as PhotoAlbum[];

function renderGallery() {
  return render(
    <BrowserRouter>
      <PhotoGallery photos={photos} albums={albums} tripId={1} canEdit />
    </BrowserRouter>
  );
}

describe('PhotoGallery controls', () => {
  it('offers Grid and List as a radiogroup that switches the layout', async () => {
    renderGallery();

    expect(screen.getByRole('radiogroup', { name: 'Gallery layout' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Grid view' })).toHaveAttribute('aria-checked', 'true');
    // The grid shows no source badges; the list does
    expect(screen.queryByText('Uploaded')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'List view' }));

    expect(screen.getByRole('radio', { name: 'List view' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Grid view' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getAllByText('Uploaded')).toHaveLength(2);
  });

  it('exposes the Favorites filter as a pressed toggle', async () => {
    renderGallery();

    const chip = screen.getByRole('button', { name: /Favorites/ });
    expect(chip).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(chip);

    expect(screen.getByRole('button', { name: /Favorites/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens the album selection as the shared modal and closes it on Escape', async () => {
    renderGallery();

    await userEvent.click(screen.getByRole('button', { name: 'Select' }));
    await userEvent.click(screen.getByRole('button', { name: 'Harbour at dusk' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to album' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Select album');
    expect(screen.getByText('Food tour')).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
