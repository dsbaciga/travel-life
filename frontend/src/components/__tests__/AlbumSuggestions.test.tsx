import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AlbumSuggestions from '../AlbumSuggestions';
import toast from 'react-hot-toast';
import photoService from '../../services/photo.service';

vi.mock('../../services/photo.service', () => ({
  default: {
    getAlbumSuggestions: vi.fn(),
    acceptAlbumSuggestion: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

vi.mock('../../hooks/useImmichThumbnail', () => ({
  useImmichThumbnailCache: () => ({
    loadThumbnails: vi.fn(),
    getThumbnailUrl: () => null,
  }),
}));

describe('AlbumSuggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(photoService.getAlbumSuggestions).mockResolvedValue([
      {
        type: 'date',
        name: 'Day 1',
        description: 'Photos from the first day',
        photoIds: [1, 2, 3],
        confidence: 0.9,
        previewPhotos: [],
        metadata: {},
      },
    ] as unknown as Awaited<ReturnType<typeof photoService.getAlbumSuggestions>>);
  });

  it('starts collapsed and expands when the header is clicked', async () => {
    render(<AlbumSuggestions tripId={7} onAlbumCreated={vi.fn()} />);

    const toggle = await screen.findByRole('button', { name: /smart album suggestions/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Day 1')).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Day 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create album' })).toBeInTheDocument();
  });
  describe('when the browser cannot save a dismissal', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      // The global test setup replaces localStorage with a mock object.
      vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
        throw new Error('quota exceeded');
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('keeps the suggestion on screen and says to try again', async () => {
      render(<AlbumSuggestions tripId={7} onAlbumCreated={vi.fn()} />);
      fireEvent.click(await screen.findByRole('button', { name: /smart album suggestions/i }));

      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

      expect(toast.error).toHaveBeenCalledWith("Couldn't dismiss that suggestion. Try again.");
      expect(screen.getByText('Day 1')).toBeInTheDocument();
    });

    it('keeps every suggestion when Dismiss all cannot be saved', async () => {
      render(<AlbumSuggestions tripId={7} onAlbumCreated={vi.fn()} />);
      await screen.findByRole('button', { name: /smart album suggestions/i });

      fireEvent.click(screen.getByRole('button', { name: 'Dismiss all suggestions' }));

      expect(toast.error).toHaveBeenCalledWith("Couldn't dismiss the suggestions. Try again.");
      expect(screen.getByRole('button', { name: /smart album suggestions/i })).toBeInTheDocument();
    });
  });
});
