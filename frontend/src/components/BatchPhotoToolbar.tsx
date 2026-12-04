import { useEffect, useState } from 'react';
import Icon from './ui/Icon';

interface BatchPhotoToolbarProps {
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onExitSelectionMode: () => void;
  onAddToAlbum: () => void;
  onLinkToEntity: () => void;
  /** Set the place of the selected photos. The button shows only when this is given. */
  onSetPlace?: () => void;
  onDelete: () => void;
  onRemoveFromAlbum?: () => void;
  isDeleting?: boolean;
  isInAlbum?: boolean;
  hasAlbums?: boolean;
}

export default function BatchPhotoToolbar({
  selectedCount,
  totalCount,
  onSelectAll,
  onDeselectAll,
  onExitSelectionMode,
  onAddToAlbum,
  onLinkToEntity,
  onSetPlace,
  onDelete,
  onRemoveFromAlbum,
  isDeleting = false,
  isInAlbum = false,
  hasAlbums = false,
}: BatchPhotoToolbarProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [shouldRender, setShouldRender] = useState(false);

  // Handle mount/unmount animation
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (selectedCount > 0) {
      setShouldRender(true);
      // Small delay to trigger animation
      timer = setTimeout(() => setIsVisible(true), 10);
    } else {
      setIsVisible(false);
      // Wait for animation to complete before unmounting
      timer = setTimeout(() => setShouldRender(false), 300);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [selectedCount]);

  if (!shouldRender) return null;

  const actionClass = 'btn-ghost-sm !min-h-[44px] !min-w-[44px] !px-0 sm:!min-h-[36px] sm:!min-w-0 sm:!px-3';

  return (
    <div
      role="region"
      aria-label="Selected photos"
      className={`fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0 md:pb-[env(safe-area-inset-bottom)] left-0 right-0 z-40 transition-transform duration-300 ease-out ${
        isVisible ? 'translate-y-0' : 'translate-y-full'
      }`}
    >
      <div className="border-t border-gray-200 bg-white/95 backdrop-blur-lg dark:border-dusk-700 dark:bg-navy-800/95">
        <div className="max-w-[1600px] mx-auto px-4 py-3 sm:px-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            {/* Left section: selection info */}
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-50 dark:bg-gold/15">
                <Icon name="check" className="text-primary-700 dark:text-gold" />
              </div>

              <div className="flex flex-col">
                <span className="text-sm font-semibold text-charcoal dark:text-white tabular-nums">
                  {selectedCount} photo{selectedCount !== 1 ? 's' : ''} selected
                </span>
                <span className="text-xs text-slate dark:text-dusk-400 tabular-nums">
                  of {totalCount} total
                </span>
              </div>

              {/* Select all / Deselect (desktop) */}
              <div className="hidden sm:flex items-center gap-1 ml-2">
                {selectedCount < totalCount && (
                  <button type="button" onClick={onSelectAll} className="btn-link-sm">
                    Select all
                  </button>
                )}
                {selectedCount > 0 && (
                  <button type="button" onClick={onDeselectAll} className="btn-link-sm">
                    Deselect
                  </button>
                )}
              </div>
            </div>

            {/* Right section: actions */}
            <div className="flex items-center gap-1 sm:gap-2">
              {/* Mobile: select all */}
              <div className="flex sm:hidden items-center gap-1">
                {selectedCount < totalCount && (
                  <button
                    type="button"
                    onClick={onSelectAll}
                    className="btn-link-sm !min-h-[44px] min-w-[44px] justify-center"
                    title="Select all"
                    aria-label="Select all"
                  >
                    All
                  </button>
                )}
              </div>

              {isInAlbum && onRemoveFromAlbum ? (
                <button
                  type="button"
                  onClick={onRemoveFromAlbum}
                  className={actionClass}
                  title="Remove from album"
                  aria-label="Remove from album"
                >
                  <Icon name="delete" size={16} />
                  <span className="hidden sm:inline">Remove</span>
                </button>
              ) : (
                <>
                  {hasAlbums && (
                    <button
                      type="button"
                      onClick={onAddToAlbum}
                      className={actionClass}
                      title="Add to album"
                      aria-label="Add to album"
                    >
                      <Icon name="album" size={16} />
                      <span className="hidden sm:inline">Album</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onLinkToEntity}
                    className={actionClass}
                    title="Link to a place, activity, or stay"
                    aria-label="Link to a place, activity, or stay"
                  >
                    <Icon name="link" size={16} />
                    <span className="hidden sm:inline">Link</span>
                  </button>

                  {onSetPlace && (
                    <button
                      type="button"
                      onClick={onSetPlace}
                      className={actionClass}
                      title="Set the place of the selected photos"
                      aria-label="Set place"
                    >
                      <Icon name="place" size={16} />
                      <span className="hidden sm:inline">Place</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onDelete}
                    disabled={isDeleting}
                    className="btn-link-danger-sm !min-h-[44px] !min-w-[44px] justify-center sm:!min-h-[36px] sm:!min-w-0"
                    title="Delete selected photos"
                    aria-label="Delete selected photos"
                  >
                    {isDeleting ? (
                      <Icon name="spinner" size={16} className="animate-spin" />
                    ) : (
                      <Icon name="delete" size={16} />
                    )}
                    <span className="hidden sm:inline">{isDeleting ? 'Deleting…' : 'Delete'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onExitSelectionMode}
                className="btn btn-secondary btn-sm !min-h-[44px] min-w-[44px] !px-3 sm:ml-1 sm:!min-h-[36px]"
                title="Exit selection mode"
                aria-label="Exit selection mode"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
