import { useState, useEffect, useRef, type ReactNode } from 'react';
import type { PhotoAlbum } from '../types/photo';
import { getFullAssetUrl } from '../lib/config';
import { getAccessToken } from '../lib/axios';
import Icon from './ui/Icon';
import Modal from './Modal';
import { Skeleton } from './Skeleton';

interface AlbumsSidebarProps {
  albums: PhotoAlbum[];
  selectedAlbumId: number | null;
  totalPhotos: number;
  unsortedPhotosCount: number;
  onSelectAlbum: (albumId: number | null) => void;
  onCreateAlbum: () => void;
  onEditAlbum: (album: PhotoAlbum) => void;
  onDeleteAlbum: (albumId: number) => void;
  /** Hides New, Edit and Delete for view-only collaborators. Defaults to true. */
  canEdit?: boolean;
  /** Show placeholder rows instead of the list (the dialog still opens meanwhile). */
  isLoading?: boolean;
  // Mobile drawer props
  isMobileDrawerOpen?: boolean;
  onCloseMobileDrawer?: () => void;
}

export default function AlbumsSidebar({
  albums,
  selectedAlbumId,
  totalPhotos,
  unsortedPhotosCount,
  onSelectAlbum,
  onCreateAlbum,
  onEditAlbum,
  onDeleteAlbum,
  canEdit = true,
  isLoading = false,
  isMobileDrawerOpen = false,
  onCloseMobileDrawer,
}: AlbumsSidebarProps) {
  const [thumbnailCache, setThumbnailCache] = useState<{ [key: number]: string }>({});
  const blobUrlsRef = useRef<string[]>([]);

  const handleSelectAlbum = (albumId: number | null) => {
    onSelectAlbum(albumId);
    // Close mobile drawer when selecting an album
    if (onCloseMobileDrawer) {
      onCloseMobileDrawer();
    }
  };

  const getAlbumThumbnail = (album: PhotoAlbum) => {
    const photo = album.coverPhoto;
    if (!photo) return null;

    if (photo.source === "immich") {
      return thumbnailCache[photo.id] || null;
    }

    if (photo.thumbnailPath) {
      return getFullAssetUrl(photo.thumbnailPath);
    }
    
    return null;
  };

  // Load thumbnails for Immich album covers
  useEffect(() => {
    const loadThumbnails = async () => {
      const token = getAccessToken();
      if (!token) return;

      const newUrls: { [key: number]: string } = {};
      const newBlobUrls: string[] = [];

      for (const album of albums) {
        const photo = album.coverPhoto;
        if (!photo || photo.source !== "immich" || !photo.thumbnailPath || thumbnailCache[photo.id]) {
          continue;
        }

        try {
          const fullUrl = getFullAssetUrl(photo.thumbnailPath);
          if (!fullUrl) continue;

          const response = await fetch(fullUrl, {
            headers: { Authorization: `Bearer ${token}` },
          });

          if (response.ok) {
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            newUrls[photo.id] = blobUrl;
            newBlobUrls.push(blobUrl);
          }
        } catch (error) {
          console.error(`Failed to load sidebar thumbnail for photo ${photo.id}:`, error);
        }
      }

      if (Object.keys(newUrls).length > 0) {
        blobUrlsRef.current = [...blobUrlsRef.current, ...newBlobUrls];
        setThumbnailCache(prev => ({ ...prev, ...newUrls }));
      }
    };

    if (albums.length > 0) {
      loadThumbnails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [albums]); // thumbnailCache excluded to avoid infinite loop

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
      blobUrlsRef.current = [];
    };
  }, []);

  const rowBase =
    'focus-ring flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors';
  const rowClass = (active: boolean) =>
    `${rowBase} ${
      active
        ? 'border border-primary-200 bg-primary-50 font-semibold text-primary-700 dark:border-gold/30 dark:bg-gold/15 dark:text-gold'
        : 'border border-transparent text-slate hover:bg-cream dark:text-dusk-300 dark:hover:bg-navy-900'
    }`;
  const tileClass =
    'flex h-8 w-8 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-cream dark:bg-navy-900';
  const countClass = 'flex-shrink-0 text-xs font-normal tabular-nums';

  // Actions that open another dialog close the mobile drawer first.
  const closeDrawer = () => onCloseMobileDrawer?.();

  const hasMore = albums.length + 2 > 7;

  const listContent: ReactNode = isLoading ? (
    <div className="space-y-2" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-9 w-full rounded-xl" />
      ))}
    </div>
  ) : (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="eyebrow text-slate dark:text-dusk-300">Albums</h3>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              closeDrawer();
              onCreateAlbum();
            }}
            className="btn-link-sm"
          >
            <Icon name="add" size={16} />
            New
          </button>
        )}
      </div>

      <div className="relative">
        <ul
          role="list"
          aria-label="Albums"
          className={`space-y-1 ${hasMore ? 'max-h-[min(26rem,55vh)] overflow-y-auto pr-1' : ''}`}
        >
          <li>
            <button
              type="button"
              onClick={() => handleSelectAlbum(null)}
              aria-current={selectedAlbumId === null ? 'true' : undefined}
              className={rowClass(selectedAlbumId === null)}
            >
              <span className={tileClass}>
                <Icon name="photos" size={18} />
              </span>
              <span className="min-w-0 flex-1 truncate">All photos</span>
              <span className={countClass}>{totalPhotos}</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => handleSelectAlbum(-1)}
              aria-current={selectedAlbumId === -1 ? 'true' : undefined}
              className={rowClass(selectedAlbumId === -1)}
            >
              <span className={tileClass}>
                <Icon name="document" size={18} />
              </span>
              <span className="min-w-0 flex-1 truncate">Unsorted</span>
              <span className={countClass}>{unsortedPhotosCount}</span>
            </button>
          </li>

          {albums.length > 0 && (
            <li role="presentation" aria-hidden="true">
              <div className="my-1 border-t border-gray-200 dark:border-dusk-700" />
            </li>
          )}

          {albums.map((album) => {
            const thumbnail = getAlbumThumbnail(album);
            const active = selectedAlbumId === album.id;
            return (
              <li key={album.id} className="group relative">
                <button
                  type="button"
                  onClick={() => handleSelectAlbum(album.id)}
                  aria-current={active ? 'true' : undefined}
                  className={`${rowClass(active)} ${
                    canEdit
                      ? 'pr-[4.75rem] lg:pr-2.5 lg:group-focus-within:pr-[4.75rem] lg:group-hover:pr-[4.75rem]'
                      : ''
                  }`}
                >
                  <span className={tileClass}>
                    {thumbnail ? (
                      <img src={thumbnail} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Icon name="album" size={18} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{album.name}</span>
                  <span
                    className={`${countClass} ${
                      canEdit ? 'lg:group-focus-within:invisible lg:group-hover:invisible' : ''
                    }`}
                  >
                    {album._count?.photoAssignments || 0}
                  </span>
                </button>

                {/* Edit and delete: on hover or focus on desktop, always shown where there is no hover */}
                {canEdit && (
                  <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        closeDrawer();
                        onEditAlbum(album);
                      }}
                      className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg text-primary-700 hover:bg-primary-50 dark:text-teal-300 dark:hover:bg-navy-700"
                      title="Edit album"
                      aria-label={`Edit album ${album.name}`}
                    >
                      <Icon name="edit" size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeDrawer();
                        onDeleteAlbum(album.id);
                      }}
                      className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/30"
                      title="Delete album"
                      aria-label={`Delete album ${album.name}`}
                    >
                      <Icon name="delete" size={16} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {hasMore && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-transparent dark:from-navy-800"
          />
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* From lg: the list sits beside the photos */}
      <div className="hidden lg:block">{listContent}</div>

      {/* Below lg: the same list in a dialog, like the Chronicle day picker */}
      {onCloseMobileDrawer && (
        <Modal
          isOpen={isMobileDrawerOpen}
          onClose={onCloseMobileDrawer}
          title="Albums"
          icon="album"
          maxWidth="sm"
        >
          {listContent}
        </Modal>
      )}
    </>
  );
}
