/**
 * PhotoMapLightbox - the photo map's click-to-view wiring
 *
 * Test cases:
 * - PML-001: Renders nothing while no photo is selected
 * - PML-002: Opens the viewer on the clicked photo, using its full-size URL
 * - PML-003: Closing the viewer clears the selection
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Photo } from '../../../types/photo';
import { createMockPhoto } from '../../../test/fixtures';

const h = vi.hoisted(() => ({ lightboxProps: vi.fn() }));

vi.mock('../../PhotoLightbox', () => ({
  default: (props: {
    photo: Photo;
    photos: Photo[];
    getPhotoUrl: (p: Photo) => string | null;
    onClose: () => void;
  }) => {
    h.lightboxProps(props);
    return (
      <div role="dialog" aria-label="Photo viewer">
        <span>{props.photo.caption}</span>
        <span data-testid="url">{props.getPhotoUrl(props.photo)}</span>
        <button type="button" onClick={props.onClose}>
          Close viewer
        </button>
      </div>
    );
  },
}));
vi.mock('../../../lib/config', () => ({
  getFullAssetUrl: (path?: string | null) => (path ? `http://assets.test${path}` : null),
}));

import PhotoMapLightbox from '../PhotoMapLightbox';

const photo = createMockPhoto({
  id: 3,
  caption: 'Fushimi Inari',
  source: 'local',
  localPath: '/uploads/3.jpg',
  thumbnailPath: '/uploads/3-thumb.jpg',
});

describe('PhotoMapLightbox', () => {
  it('PML-001: renders nothing without a photo', () => {
    render(<PhotoMapLightbox tripId={5} photo={null} onPhotoChange={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('PML-002: opens the viewer on the clicked photo', () => {
    render(<PhotoMapLightbox tripId={5} photo={photo} onPhotoChange={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Photo viewer' })).toBeInTheDocument();
    expect(screen.getByText('Fushimi Inari')).toBeInTheDocument();
    expect(screen.getByTestId('url')).toHaveTextContent('http://assets.test/uploads/3.jpg');
    expect(h.lightboxProps).toHaveBeenCalledWith(
      expect.objectContaining({ photos: [photo], tripId: 5 })
    );
  });

  it('PML-003: closing the viewer clears the selection', () => {
    const onPhotoChange = vi.fn();
    render(<PhotoMapLightbox tripId={5} photo={photo} onPhotoChange={onPhotoChange} />);
    screen.getByRole('button', { name: 'Close viewer' }).click();
    expect(onPhotoChange).toHaveBeenCalledWith(null);
  });
});
