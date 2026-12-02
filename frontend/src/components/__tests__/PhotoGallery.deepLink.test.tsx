/**
 * PhotoGallery `openPhotoId` deep link (the `?photo=` link from global search)
 *
 * - PGD-001: a photo in the loaded page opens in the lightbox without a fetch
 * - PGD-002: a photo on a page that is not loaded is fetched, then opened
 * - PGD-003: the handled callback fires once, and a missing photo toasts instead of opening
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router';
import { createMockPhoto } from '../../test/fixtures';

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

vi.mock('../ProgressiveImage', () => ({ default: () => <div /> }));
vi.mock('../PhotoLightbox', () => ({
  default: ({ photo }: { photo: { id: number } }) => <div data-testid="lightbox">photo {photo.id}</div>,
}));

const { getPhotoById, toastError } = vi.hoisted(() => ({
  getPhotoById: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock('../../services/photo.service', () => ({
  photoService: { getPhotoById },
  default: { getPhotoById },
}));
vi.mock('react-hot-toast', () => ({
  default: { error: toastError, success: vi.fn() },
}));

import PhotoGallery from '../PhotoGallery';

function renderGallery(openPhotoId: number, onHandled = vi.fn()) {
  const photos = [createMockPhoto({ id: 1 }), createMockPhoto({ id: 2 })];
  render(
    <BrowserRouter>
      <PhotoGallery photos={photos} openPhotoId={openPhotoId} onOpenPhotoHandled={onHandled} />
    </BrowserRouter>
  );
  return onHandled;
}

describe('PhotoGallery openPhotoId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PGD-001: opens a loaded photo without fetching', async () => {
    const onHandled = renderGallery(2);
    expect(await screen.findByTestId('lightbox')).toHaveTextContent('photo 2');
    expect(getPhotoById).not.toHaveBeenCalled();
    expect(onHandled).toHaveBeenCalledTimes(1);
  });

  it('PGD-002: fetches a photo that is not on the loaded page', async () => {
    getPhotoById.mockResolvedValue(createMockPhoto({ id: 99 }));
    const onHandled = renderGallery(99);
    expect(await screen.findByTestId('lightbox')).toHaveTextContent('photo 99');
    expect(getPhotoById).toHaveBeenCalledWith(99);
    await waitFor(() => expect(onHandled).toHaveBeenCalledTimes(1));
  });

  it('PGD-003: a photo that no longer exists toasts and opens nothing', async () => {
    getPhotoById.mockRejectedValue(new Error('404'));
    const onHandled = renderGallery(404);
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('lightbox')).not.toBeInTheDocument();
    await waitFor(() => expect(onHandled).toHaveBeenCalledTimes(1));
  });
});
