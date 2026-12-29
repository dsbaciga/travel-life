import type { Photo } from '../../types/photo';
import ProgressiveImage from '../ProgressiveImage';
import FavoriteStarButton from '../FavoriteStarButton';
import Icon from '../ui/Icon';
import { formatDuration } from '../../utils/duration';

export interface PhotoItemProps {
  photo: Photo;
  index: number;
  thumbnailUrl: string | null;
  isSelected: boolean;
  selectionMode: boolean;
  coverPhotoId?: number | null;
  onToggleSelection: (photoId: number, shiftKey: boolean) => void;
  onSelectPhoto: (photo: Photo) => void;
  onToggleFavorite: (photo: Photo) => void;
  canEdit: boolean;
}

/**
 * Individual photo grid item extracted as a separate component to be shared
 * between the simple grid and the virtualized grid renderers.
 */
export function PhotoGridItem({
  photo,
  index,
  thumbnailUrl,
  isSelected,
  selectionMode,
  coverPhotoId,
  onToggleSelection,
  onSelectPhoto,
  onToggleFavorite,
  canEdit,
}: PhotoItemProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={photo.caption || `Photo ${index + 1}`}
      {...(selectionMode && { 'aria-pressed': isSelected })}
      className={`focus-ring relative group cursor-pointer aspect-square overflow-hidden rounded-xl border bg-cream transition-colors duration-200 dark:bg-navy-900 ${
        isSelected
          ? 'border-transparent ring-2 ring-primary-500 dark:ring-gold'
          : 'border-gray-200 hover:border-primary-300 dark:border-dusk-700 dark:hover:border-dusk-500'
      }`}
      onClick={(e) =>
        selectionMode
          ? onToggleSelection(photo.id, e.shiftKey)
          : onSelectPhoto(photo)
      }
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (selectionMode) {
            onToggleSelection(photo.id, e.shiftKey);
          } else {
            onSelectPhoto(photo);
          }
        }
      }}
    >
      {thumbnailUrl ? (
        <ProgressiveImage
          src={thumbnailUrl}
          alt={photo.caption || 'Photo'}
          aspectRatio="1/1"
          imgClassName="transform group-hover:scale-[1.03] transition-transform duration-500"
          lazy={index > 20}
          rootMargin="400px"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-slate/40 dark:text-warm-gray/40">
          <Icon name="photo" size={40} />
        </div>
      )}

      {/* Video indicator */}
      {photo.mediaType === 'video' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="bg-black/60 rounded-full p-2.5">
            <Icon name="play" size={24} className="text-white" />
          </div>
        </div>
      )}

      {/* Video duration badge */}
      {photo.mediaType === 'video' && photo.duration && (
        <div className="absolute bottom-2 right-2 z-10 rounded bg-black/70 px-1.5 py-0.5 text-xs tabular-nums text-white">
          {formatDuration(photo.duration)}
        </div>
      )}

      {/* Gradient overlay on hover */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
        {photo.caption && (
          <div className="absolute bottom-0 left-0 right-0 p-4 transform translate-y-2 group-hover:translate-y-0 transition-transform duration-300">
            <p className="text-white font-body text-sm font-medium line-clamp-2">
              {photo.caption}
            </p>
          </div>
        )}
      </div>

      {/* Badges */}
      {coverPhotoId === photo.id && (
        <div className="absolute bottom-1.5 left-1.5 z-10 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-gold ring-1 ring-gold/50 sm:bottom-auto sm:left-2 sm:top-2 sm:text-xs">
          Cover<span className="hidden sm:inline"> photo</span>
        </div>
      )}

      {/* Favorite star: always visible when starred, otherwise on hover/focus */}
      {!selectionMode && (
        <FavoriteStarButton
          readOnly={!canEdit}
          isFavorite={photo.isFavorite === true}
          onToggle={() => onToggleFavorite(photo)}
          className={`absolute top-2 right-2 z-20 ${
            photo.isFavorite
              ? ''
              : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100'
          }`}
        />
      )}

      {/* Selection checkbox */}
      {selectionMode && (
        <div className="absolute top-2 left-2 z-10">
          <div
            className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
              isSelected
                ? 'border-primary-600 bg-primary-600 dark:border-gold dark:bg-gold'
                : 'border-gray-300 bg-white/90 backdrop-blur-sm dark:border-dusk-500 dark:bg-navy-800/90'
            }`}
          >
            {isSelected && (
              <Icon name="check" className="text-white dark:text-navy-900" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Individual photo row rendered in the gallery's list view.
 */
export function PhotoListItem({
  photo,
  index,
  thumbnailUrl,
  isSelected,
  selectionMode,
  coverPhotoId,
  onToggleSelection,
  onSelectPhoto,
  onToggleFavorite,
  canEdit,
}: PhotoItemProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={photo.caption || `Photo ${index + 1}`}
      {...(selectionMode && { 'aria-pressed': isSelected })}
      className={`focus-ring relative group cursor-pointer rounded-xl border bg-white p-3 transition-colors dark:bg-navy-800 ${
        isSelected
          ? 'border-transparent ring-2 ring-primary-500 dark:ring-gold'
          : 'border-gray-200 hover:border-primary-300 dark:border-dusk-700 dark:hover:border-dusk-500'
      }`}
      onClick={(e) =>
        selectionMode
          ? onToggleSelection(photo.id, e.shiftKey)
          : onSelectPhoto(photo)
      }
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (selectionMode) {
            onToggleSelection(photo.id, e.shiftKey);
          } else {
            onSelectPhoto(photo);
          }
        }
      }}
    >
      <div className="flex items-center gap-3">
        {selectionMode && (
          <div className="flex-shrink-0">
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
                isSelected
                  ? 'border-primary-600 bg-primary-600 dark:border-gold dark:bg-gold'
                  : 'border-gray-300 bg-white dark:border-dusk-500 dark:bg-navy-800'
              }`}
            >
              {isSelected && (
                <Icon name="check" className="text-white dark:text-navy-900" />
              )}
            </div>
          </div>
        )}

        {/* Thumbnail */}
        <div className="h-20 w-20 flex-shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-cream dark:border-dusk-700 dark:bg-navy-900">
          {thumbnailUrl ? (
            <ProgressiveImage
              src={thumbnailUrl}
              alt={photo.caption || 'Photo'}
              aspectRatio="1/1"
              imgClassName="transform group-hover:scale-[1.03] transition-transform duration-500"
              lazy={true}
              rootMargin="400px"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate/40 dark:text-warm-gray/40">
              <Icon name="photo" size={32} />
            </div>
          )}
        </div>

        {/* Info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              {photo.caption && (
                <p className="mb-1 line-clamp-2 font-display text-base font-semibold text-charcoal dark:text-white">
                  {photo.caption}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate dark:text-dusk-400">
                {photo.takenAt && (
                  <span className="flex items-center gap-1 tabular-nums">
                    <Icon name="calendar" size={14} />
                    {new Date(photo.takenAt).toLocaleDateString()}
                  </span>
                )}
                {photo.location?.name && (
                  <span className="place-name">{photo.location.name}</span>
                )}
              </div>
            </div>

            {/* Badges */}
            <div className="flex flex-shrink-0 items-center gap-1.5">
              {!selectionMode && (
                <FavoriteStarButton
                  readOnly={!canEdit}
                  variant="inline"
                  isFavorite={photo.isFavorite === true}
                  onToggle={() => onToggleFavorite(photo)}
                />
              )}
              {photo.mediaType === 'video' && (
                <span className="flex items-center gap-1 rounded border border-gray-200 px-1.5 py-0.5 text-xs text-slate dark:border-dusk-700 dark:text-dusk-300">
                  <Icon name="play" size={12} />
                  Video
                  {photo.duration && (
                    <span className="tabular-nums">
                      ({formatDuration(photo.duration)})
                    </span>
                  )}
                </span>
              )}
              {coverPhotoId === photo.id && (
                <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                  Cover
                </span>
              )}
              <span className="rounded border border-gray-200 px-1.5 py-0.5 text-xs text-slate dark:border-dusk-700 dark:text-dusk-300">
                {photo.source === 'local' ? 'Uploaded' : 'Immich'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
