import type { PhotoSortField, PhotoSortOrder } from '../../services/photo.service';
import Icon from '../ui/Icon';
import SegmentedControl from '../ui/SegmentedControl';

interface PhotoGalleryToolbarProps {
  viewMode: 'grid' | 'list';
  onViewModeChange: (mode: 'grid' | 'list') => void;
  sortBy: PhotoSortField;
  sortOrder: PhotoSortOrder;
  onSortChange: (sortBy: string, sortOrder: string) => void;
  favoritesOnly: boolean;
  favoriteCount: number;
  isFavoritesControlled: boolean;
  favoritesTotal?: number;
  onToggleFavoritesOnly: () => void;
  displayedPhotoCount: number;
  retryableFailedCount: number;
  permanentlyFailedCount: number;
  onRetryFailedThumbnails: () => void;
  selectionMode: boolean;
  onToggleSelectionMode: () => void;
  totalPhotosInView: number;
  loadedPhotoCount: number;
  canLoadAllPhotos: boolean;
  onLoadAllPhotos: () => void;
}

export default function PhotoGalleryToolbar({
  viewMode,
  onViewModeChange,
  sortBy,
  sortOrder,
  onSortChange,
  favoritesOnly,
  favoriteCount,
  isFavoritesControlled,
  favoritesTotal,
  onToggleFavoritesOnly,
  displayedPhotoCount,
  retryableFailedCount,
  permanentlyFailedCount,
  onRetryFailedThumbnails,
  selectionMode,
  onToggleSelectionMode,
  totalPhotosInView,
  loadedPhotoCount,
  canLoadAllPhotos,
  onLoadAllPhotos,
}: PhotoGalleryToolbarProps) {
  return (
    <>
      {/* Controls: layout, sort and filter on the left; count, retry and select on the right */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            size="sm"
            ariaLabel="Gallery layout"
            value={viewMode}
            onChange={onViewModeChange}
            options={[
              { value: 'grid', label: 'Grid view', icon: 'grid', title: 'Grid view', iconOnly: true },
              { value: 'list', label: 'List view', icon: 'list', title: 'List view', iconOnly: true },
            ]}
          />

          <select
            value={`${sortBy}-${sortOrder}`}
            onChange={(e) => {
              const [newSortBy, newSortOrder] = e.target.value.split('-');
              onSortChange(newSortBy, newSortOrder);
            }}
            className="input focus-ring !w-auto py-1.5 text-sm"
            aria-label="Sort photos"
          >
            <option value="date-desc">Latest first</option>
            <option value="date-asc">Oldest first</option>
            <option value="caption-asc">Caption A to Z</option>
            <option value="caption-desc">Caption Z to A</option>
            <option value="created-desc">Recently added</option>
            <option value="created-asc">First added</option>
          </select>

          <button
            type="button"
            onClick={onToggleFavoritesOnly}
            aria-pressed={favoritesOnly}
            title={
              favoriteCount === 0
                ? 'No favorites yet. Star a photo to add it here.'
                : 'Show only favorite photos'
            }
            className={`chip ${favoritesOnly ? 'chip-active' : ''}`}
          >
            <Icon name={favoritesOnly ? 'starFilled' : 'star'} size={14} />
            <span className="tabular-nums">
              Favorites
              {favoriteCount > 0 && (!isFavoritesControlled || (favoritesOnly && favoritesTotal !== undefined))
                ? ` (${favoriteCount})`
                : ''}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs tabular-nums text-slate dark:text-dusk-400">
            {`${displayedPhotoCount} photo${displayedPhotoCount !== 1 ? 's' : ''}`}
          </span>

          {retryableFailedCount > 0 && (
            <button
              type="button"
              onClick={onRetryFailedThumbnails}
              className="chip"
              title={`${retryableFailedCount} thumbnail(s) failed to load. Click to retry.`}
            >
              <Icon name="refresh" size={14} />
              <span className="tabular-nums">Retry {retryableFailedCount}</span>
            </button>
          )}
          {permanentlyFailedCount > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-red-200 px-2 py-1 text-xs tabular-nums text-red-700 dark:border-red-400/30 dark:text-red-300"
              title={`${permanentlyFailedCount} thumbnail(s) failed after maximum retries`}
            >
              <Icon name="error" size={12} />
              {permanentlyFailedCount} failed
            </span>
          )}

          <button
            type="button"
            onClick={onToggleSelectionMode}
            aria-pressed={selectionMode}
            className={`btn-ghost-sm ${
              selectionMode
                ? '!border-primary-500/50 !bg-primary-50 !text-primary-700 dark:!border-gold/40 dark:!bg-gold/15 dark:!text-gold'
                : ''
            }`}
          >
            <Icon name={selectionMode ? 'close' : 'success'} size={16} />
            {selectionMode ? 'Done' : 'Select'}
          </button>
        </div>
      </div>

      {selectionMode && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="text-sm text-slate dark:text-dusk-400">
            <span className="[@media(pointer:coarse)]:hidden">
              Click photos to select. Hold Shift for range selection.
            </span>
            <span className="hidden [@media(pointer:coarse)]:inline">Tap photos to select.</span>
          </span>
          {totalPhotosInView > loadedPhotoCount && canLoadAllPhotos && (
            <button type="button" onClick={onLoadAllPhotos} className="btn-link-sm">
              Load all <span className="tabular-nums">{totalPhotosInView}</span> photos
            </button>
          )}
        </div>
      )}
    </>
  );
}
