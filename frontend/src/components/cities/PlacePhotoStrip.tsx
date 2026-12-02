import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import photoService from '../../services/photo.service';
import type { Photo } from '../../types/photo';
import { useImmichThumbnailCache } from '../../hooks/useImmichThumbnail';
import { getFullAssetUrl } from '../../lib/config';
import Icon from '../ui/Icon';

const PhotoLightbox = lazy(() => import('../PhotoLightbox'));

interface PlacePhotoStripProps {
  tripId: number;
  placeName: string;
  /** Up to four photo ids from the cities response. */
  photoIds: number[];
  /** All photos at the place, shown as "+N" when there are more than the thumbnails. */
  photoCount: number;
}

/** True once `ref` has come near the viewport (or at once where IntersectionObserver is missing). */
function useNearViewport(ref: React.RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}

/**
 * Thumbnails of the photos taken at a place. The cities response carries only photo ids, so the
 * photos load when the strip scrolls into view (Immich thumbnails go through the authenticated
 * cache, as in the Chronicle's day strip). A thumbnail opens the photo in the lightbox.
 */
export default function PlacePhotoStrip({ tripId, placeName, photoIds, photoCount }: PlacePhotoStripProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const near = useNearViewport(containerRef);
  const results = useQueries({
    queries: photoIds.map((id) => ({
      queryKey: ['photo', id],
      queryFn: () => photoService.getPhotoById(id),
      enabled: near,
      staleTime: 5 * 60 * 1000,
    })),
  });
  const photos = results.map((r) => r.data).filter((p): p is Photo => Boolean(p));
  const { getThumbnailUrl, loadThumbnails } = useImmichThumbnailCache();
  const [lightboxPhoto, setLightboxPhoto] = useState<Photo | null>(null);

  const loadedKey = photos.map((p) => p.id).join(',');
  useEffect(() => {
    void loadThumbnails(photos);
    // loadThumbnails is recreated each render and skips photos it already has.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKey]);

  if (photoIds.length === 0) return null;

  const stripUrl = (photo: Photo): string | null =>
    photo.source === 'immich' || photo.thumbnailPath?.includes('/api/immich/')
      ? getThumbnailUrl(photo.id)
      : getFullAssetUrl(photo.thumbnailPath || photo.localPath);
  const lightboxUrl = (photo: Photo): string | null =>
    photo.source === 'immich' ? getThumbnailUrl(photo.id) : getFullAssetUrl(photo.localPath || photo.thumbnailPath);

  const extra = photoCount - photoIds.length;

  return (
    <div ref={containerRef} className="flex items-center gap-2" data-testid="place-photo-strip">
      {photoIds.map((id) => {
        const photo = photos.find((p) => p.id === id);
        const src = photo ? stripUrl(photo) : null;
        return (
          <button
            key={id}
            type="button"
            disabled={!photo}
            onClick={() => photo && setLightboxPhoto(photo)}
            aria-label={`Open photo from ${placeName}`}
            className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-cream hover:opacity-90 dark:border-dusk-700 dark:bg-navy-900 sm:h-16 sm:w-16"
          >
            {src ? (
              <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-slate dark:text-dusk-400">
                <Icon name="photo" size={18} />
              </span>
            )}
          </button>
        );
      })}
      {extra > 0 && (
        <span className="text-xs font-medium text-slate dark:text-dusk-400">+{extra} more</span>
      )}
      {lightboxPhoto && (
        <Suspense fallback={null}>
          <PhotoLightbox
            photo={lightboxPhoto}
            photos={photos}
            getPhotoUrl={lightboxUrl}
            onClose={() => setLightboxPhoto(null)}
            onNavigate={setLightboxPhoto}
            tripId={tripId}
          />
        </Suspense>
      )}
    </div>
  );
}
