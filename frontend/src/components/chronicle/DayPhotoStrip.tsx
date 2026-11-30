import { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import photoService from '../../services/photo.service';
import type { Photo } from '../../types/photo';
import { useImmichThumbnailCache } from '../../hooks/useImmichThumbnail';
import { getFullAssetUrl } from '../../lib/config';
import Icon from '../ui/Icon';

const PhotoLightbox = lazy(() => import('../PhotoLightbox'));

const STRIP_SIZE = 6;

interface DayPhotoStripProps {
  tripId: number;
  dayKey: string;
  tripTimezone: string;
  onOpenPhotos: () => void;
}

/**
 * Compact horizontal thumbnail strip of photos taken on `dayKey`, shown in
 * Relive mode so the day's memories sit directly alongside its journal & meals.
 */
export default function DayPhotoStrip({
  tripId,
  dayKey,
  tripTimezone,
  onOpenPhotos,
}: DayPhotoStripProps) {
  const { data } = useQuery({
    queryKey: ['chronicleDayPhotos', tripId, dayKey, tripTimezone],
    queryFn: () => photoService.getPhotosByDate(tripId, dayKey, tripTimezone),
    staleTime: 60_000,
  });

  const matching = data?.photos ?? [];

  // Immich thumbnails need the Bearer token, so they load through the shared
  // authenticated cache (a plain <img src> would 401). Only the visible six load
  // up front; the rest load when the lightbox opens.
  const { getThumbnailUrl, loadThumbnails } = useImmichThumbnailCache();
  const [lightboxPhoto, setLightboxPhoto] = useState<Photo | null>(null);

  useEffect(() => {
    void loadThumbnails(lightboxPhoto ? matching : matching.slice(0, STRIP_SIZE));
    // loadThumbnails is recreated each render and skips photos it already has.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, lightboxPhoto]);

  if (matching.length === 0) return null;

  const getStripUrl = (photo: Photo): string | null =>
    photo.source === 'immich' || photo.thumbnailPath?.includes('/api/immich/')
      ? getThumbnailUrl(photo.id)
      : getFullAssetUrl(photo.thumbnailPath || photo.localPath);

  const getLightboxUrl = (photo: Photo): string | null =>
    photo.source === 'immich'
      ? getThumbnailUrl(photo.id)
      : getFullAssetUrl(photo.localPath || photo.thumbnailPath);

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-charcoal dark:text-white">
          <Icon name="photos" size={15} className="text-primary-600 dark:text-gold" />
          <span>{matching.length} {matching.length === 1 ? 'photo' : 'photos'} from this day</span>
        </div>
        <button
          type="button"
          onClick={onOpenPhotos}
          className="text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
        >
          Open gallery →
        </button>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {matching.slice(0, STRIP_SIZE).map((photo) => {
          const src = getStripUrl(photo);
          return (
            <button
              key={photo.id}
              type="button"
              onClick={() => setLightboxPhoto(photo)}
              className="aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 hover:opacity-90 transition-opacity"
              title={photo.caption || 'View photo'}
            >
              {src ? (
                <img
                  src={src}
                  alt={photo.caption || 'Trip photo'}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate dark:text-dusk-400">
                  <Icon name="photo" size={20} />
                </div>
              )}
            </button>
          );
        })}
      </div>
      {lightboxPhoto && (
        <Suspense fallback={null}>
          <PhotoLightbox
            photo={lightboxPhoto}
            photos={matching}
            getPhotoUrl={getLightboxUrl}
            onClose={() => setLightboxPhoto(null)}
            onNavigate={setLightboxPhoto}
            tripId={tripId}
          />
        </Suspense>
      )}
    </div>
  );
}
