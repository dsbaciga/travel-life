import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import photoService from '../../services/photo.service';
import { getFullAssetUrl } from '../../lib/config';
import { dayKeyInTimezone } from '../../utils/timezone';
import Icon from '../ui/Icon';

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
    queryKey: ['chronicleDayPhotos', tripId],
    queryFn: () => photoService.getPhotosByTrip(tripId, { skip: 0, take: 120, sortBy: 'date', sortOrder: 'asc' }),
    staleTime: 60_000,
  });

  const matching = useMemo(() => {
    const photos = data?.photos ?? [];
    return photos.filter((p) => {
      if (!p.takenAt) return false;
      return dayKeyInTimezone(p.takenAt, tripTimezone) === dayKey;
    });
  }, [data?.photos, dayKey, tripTimezone]);

  if (matching.length === 0) return null;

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
          Open Gallery →
        </button>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {matching.slice(0, 6).map((photo) => {
          const src = photo.thumbnailPath || photo.localPath;
          return (
            <button
              key={photo.id}
              type="button"
              onClick={onOpenPhotos}
              className="aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 hover:opacity-90 transition-opacity"
              title={photo.caption || 'View in gallery'}
            >
              {src ? (
                <img
                  src={getFullAssetUrl(src) ?? undefined}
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
    </div>
  );
}
