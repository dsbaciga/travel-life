import { useCallback, useEffect, useState } from 'react';
import type { PublicPhoto } from '../../services/share.service';
import { getFullAssetUrl } from '../../lib/config';
import Icon from '../ui/Icon';

/**
 * `photos` are the tiles of this grid; `sequence` is what the lightbox steps through. The page
 * passes the highlights followed by the other photos to both grids, so arrows move through one
 * continuous order whichever grid was opened.
 */
export function PublicTripPhotoGrid({
  photos: tiles,
  sequence,
}: {
  photos: PublicPhoto[];
  sequence?: PublicPhoto[];
}) {
  const photos = sequence ?? tiles;
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const close = useCallback(() => setLightboxIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setLightboxIndex((current) => {
        if (current === null) return current;
        return (current + delta + photos.length) % photos.length;
      });
    },
    [photos.length]
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, close, step]);

  if (tiles.length === 0) return null;

  const selected = lightboxIndex !== null ? photos[lightboxIndex] : null;

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3">
        {tiles.map((photo) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setLightboxIndex(Math.max(0, photos.findIndex((p) => p.id === photo.id)))}
            className="group relative aspect-square overflow-hidden rounded-xl bg-cream dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:focus:ring-gold"
            aria-label={photo.caption || 'View photo'}
          >
            <img
              src={getFullAssetUrl(photo.thumbnailUrl) ?? undefined}
              alt={photo.caption || ''}
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </button>
        ))}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-black/90"
            onClick={close}
          />
          <button
            type="button"
            onClick={close}
            className="absolute top-4 right-4 z-20 p-2 text-white/80 hover:text-white leading-none"
            aria-label="Close"
          >
            <Icon name="close" size={24} />
          </button>
          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                className="absolute left-2 sm:left-6 z-20 p-3 text-white/80 hover:text-white leading-none"
                aria-label="Previous photo"
              >
                <Icon name="chevronLeft" size={32} />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                className="absolute right-2 sm:right-6 z-20 p-3 text-white/80 hover:text-white leading-none"
                aria-label="Next photo"
              >
                <Icon name="chevronRight" size={32} />
              </button>
            </>
          )}
          <figure className="relative z-10 max-w-full max-h-full flex flex-col items-center gap-3">
            <img
              src={getFullAssetUrl(selected.url) ?? undefined}
              alt={selected.caption || ''}
              className="max-w-full max-h-[80vh] object-contain rounded-lg"
            />
            {selected.caption && (
              <figcaption className="text-sm text-white/90 text-center max-w-2xl">
                {selected.caption}
              </figcaption>
            )}
          </figure>
        </div>
      )}
    </>
  );
}
