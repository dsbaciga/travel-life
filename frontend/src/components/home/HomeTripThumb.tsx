import Icon from '../ui/Icon';
import { useImmichThumbnail } from '../../hooks/useImmichThumbnail';
import type { Trip } from '../../types/trip';

/** Path and source for `useImmichThumbnail` from a trip's uploaded cover or cover photo. */
function coverSource(trip: Trip | undefined): { path: string | null; source: string | null } {
  if (!trip) return { path: null, source: null };
  if (trip.coverImagePath) {
    return { path: trip.coverImageThumbnailPath || trip.coverImagePath, source: 'local' };
  }
  const photo = trip.coverPhoto;
  if (!photo) return { path: null, source: null };
  return { path: photo.thumbnailPath || photo.localPath, source: photo.source };
}

interface HomeTripThumbProps {
  trip: Trip;
  size?: 'sm' | 'md' | 'banner';
  className?: string;
}

/**
 * Renders a trip's cover image (local or Immich via the authenticated proxy),
 * falling back to a soft tinted tile with a compass icon when no cover is set.
 */
export default function HomeTripThumb({ trip, size = 'md', className = '' }: HomeTripThumbProps) {
  const { path, source } = coverSource(trip);
  const url = useImmichThumbnail(path, source);

  const sizeClasses =
    size === 'sm'
      ? 'w-11 h-11 rounded-lg'
      : size === 'banner'
        ? 'w-full h-28 rounded-xl'
        : 'w-14 h-14 rounded-xl';

  if (url) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        className={`flex-none object-cover ${sizeClasses} ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`flex-none flex items-center justify-center bg-gradient-to-br from-primary-100 to-accent-100 dark:from-navy-700 dark:to-navy-800 text-primary-600 dark:text-gold/80 ${sizeClasses} ${className}`}
    >
      <Icon name="trip" size={size === 'banner' ? 28 : size === 'sm' ? 18 : 22} />
    </span>
  );
}
