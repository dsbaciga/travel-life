import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';
import type { PhotoAlbum, Photo, AlbumWithPhotos } from '../types/photo';
import photoService from '../services/photo.service';
import { getFullAssetUrl } from '../lib/config';
import { getAccessToken } from '../lib/axios';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useTripLinkSummary } from '../hooks/useTripLinkSummary';
import { usePagedPagination } from '../hooks/usePagedPagination';
import toast from 'react-hot-toast';

// Import reusable components
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import LinkButton from '../components/LinkButton';
import Pagination from '../components/Pagination';
import { PhotoIcon } from '../components/icons';
import { stripMarkdown } from '../utils/stripMarkdown';
import Icon from '../components/ui/Icon';
import Modal from '../components/Modal';

export default function AlbumsPage() {
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const parsedTripId = tripId ? parseInt(tripId) : undefined;
  const { getLinkSummary, invalidate: invalidateLinkSummary } = useTripLinkSummary(parsedTripId);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [albumName, setAlbumName] = useState('');
  const [albumDescription, setAlbumDescription] = useState('');
  const [showCoverSelector, setShowCoverSelector] = useState(false);
  const [selectedAlbum, setSelectedAlbum] = useState<AlbumWithPhotos | null>(null);
  const [albumPhotos, setAlbumPhotos] = useState<Photo[]>([]);
  const [thumbnailCache, setThumbnailCache] = useState<{ [key: number]: string }>({});
  const [failedThumbnails, setFailedThumbnails] = useState<Set<number>>(new Set());
  const blobUrlsRef = useRef<string[]>([]);
  const thumbnailCacheRef = useRef(thumbnailCache);
  thumbnailCacheRef.current = thumbnailCache;

  // Paged pagination for albums
  const loadAlbumsPage = useCallback(
    async (skip: number, take: number) => {
      if (!tripId) {
        return { items: [], total: 0, hasMore: false };
      }
      const data = await photoService.getAlbumsByTrip(parseInt(tripId), { skip, take });
      return {
        items: data.albums,
        total: data.totalAlbums,
        hasMore: data.hasMore,
      };
    },
    [tripId]
  );

  const albumPagination = usePagedPagination<PhotoAlbum>(loadAlbumsPage, {
    pageSize: 30,
    onError: () => toast.error("Couldn't load albums. Try again."),
  });
  const paginationRef = useRef(albumPagination);
  paginationRef.current = albumPagination;

  const getCoverPhotoUrl = (album: PhotoAlbum): string | null => {
    if (!album.coverPhoto) return null;
    
    // For Immich photos, use blob URL from cache if available
    if (album.coverPhoto.source === "immich") {
      return thumbnailCache[album.coverPhoto.id] || null;
    }

    const path = album.coverPhoto.thumbnailPath || album.coverPhoto.localPath;
    if (!path || path === '') return null;
    return getFullAssetUrl(path);
  };

  useEffect(() => {
    if (tripId) {
      paginationRef.current.loadInitial();
    }
  }, [tripId]);

  useEffect(() => {
    const loadCoverThumbnails = async () => {
      const token = getAccessToken();
      if (!token) return;

      const currentCache = thumbnailCacheRef.current;
      const newUrls: { [key: number]: string } = {};
      const newBlobUrls: string[] = [];
      const newFailedIds: number[] = [];

      for (const album of albumPagination.items) {
        const photo = album.coverPhoto;
        if (!photo || photo.source !== "immich" || !photo.thumbnailPath || currentCache[photo.id]) {
          continue;
        }

        try {
          const fullUrl = getFullAssetUrl(photo.thumbnailPath);
          if (!fullUrl) {
            newFailedIds.push(album.id);
            continue;
          }

          const response = await fetch(fullUrl, {
            headers: { Authorization: `Bearer ${token}` },
          });

          if (response.ok) {
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            newUrls[photo.id] = blobUrl;
            newBlobUrls.push(blobUrl);
          } else {
            newFailedIds.push(album.id);
          }
        } catch (error) {
          console.error(`Failed to load cover for album ${album.id}:`, error);
          newFailedIds.push(album.id);
        }
      }

      if (Object.keys(newUrls).length > 0) {
        blobUrlsRef.current = [...blobUrlsRef.current, ...newBlobUrls];
        setThumbnailCache(prev => ({ ...prev, ...newUrls }));
      }

      if (newFailedIds.length > 0) {
        setFailedThumbnails(prev => {
          const next = new Set(prev);
          newFailedIds.forEach(id => next.add(id));
          return next;
        });
      }
    };

    if (albumPagination.items.length > 0) {
      loadCoverThumbnails();
    }
  }, [albumPagination.items]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
      blobUrlsRef.current = [];
    };
  }, []);

  const handleRetryThumbnail = async (album: PhotoAlbum) => {
    const photo = album.coverPhoto;
    if (!photo || photo.source !== "immich" || !photo.thumbnailPath) return;

    // Remove from failed set to show loading state
    setFailedThumbnails(prev => {
      const next = new Set(prev);
      next.delete(album.id);
      return next;
    });

    const token = getAccessToken();
    if (!token) {
      setFailedThumbnails(prev => {
        const next = new Set(prev);
        next.add(album.id);
        return next;
      });
      return;
    }

    try {
      const fullUrl = getFullAssetUrl(photo.thumbnailPath);
      if (!fullUrl) {
        setFailedThumbnails(prev => {
          const next = new Set(prev);
          next.add(album.id);
          return next;
        });
        return;
      }

      const response = await fetch(fullUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        blobUrlsRef.current.push(blobUrl);
        setThumbnailCache(prev => ({ ...prev, [photo.id]: blobUrl }));
      } else {
        setFailedThumbnails(prev => {
          const next = new Set(prev);
          next.add(album.id);
          return next;
        });
      }
    } catch (error) {
      console.error(`Retry failed for album ${album.id}:`, error);
      setFailedThumbnails(prev => {
        const next = new Set(prev);
        next.add(album.id);
        return next;
      });
    }
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripId || !albumName.trim()) return;

    try {
      await photoService.createAlbum({
        tripId: parseInt(tripId),
        name: albumName,
        description: albumDescription || undefined,
      });

      setAlbumName('');
      setAlbumDescription('');
      setShowCreateForm(false);
      albumPagination.reset();
    } catch {
      toast.error("Couldn't create album. Try again.");
    }
  };

  const handleDeleteAlbum = async (albumId: number) => {
    const confirmed = await confirm({
      title: 'Delete album',
      message: 'The album is deleted. The photos stay in your library.',
      confirmLabel: 'Delete album',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }

    try {
      await photoService.deleteAlbum(albumId);
      // Reload current page (or go to previous if this was the last item on the page)
      albumPagination.loadPage(albumPagination.currentPage);
    } catch {
      toast.error("Couldn't delete album. Try again.");
    }
  };

  const handleOpenCoverSelector = async (album: PhotoAlbum) => {
    try {
      // Load full album data with photos
      const fullAlbum = await photoService.getAlbumById(album.id, { skip: 0, take: 100 });
      setSelectedAlbum(fullAlbum);
      setAlbumPhotos(fullAlbum.photos.map(p => p.photo));
      setShowCoverSelector(true);

      // Load thumbnails for selector
      const token = getAccessToken();
      if (token) {
        const newUrls: { [key: number]: string } = {};
        const newBlobUrls: string[] = [];

        for (const { photo } of fullAlbum.photos) {
          if (photo.source !== "immich" || !photo.thumbnailPath || thumbnailCache[photo.id]) {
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
          } catch (err) {
            console.error(`Failed to load selection thumbnail for photo ${photo.id}:`, err);
          }
        }

        if (Object.keys(newUrls).length > 0) {
          blobUrlsRef.current = [...blobUrlsRef.current, ...newBlobUrls];
          setThumbnailCache(prev => ({ ...prev, ...newUrls }));
        }
      }
    } catch (err) {
      console.error('Failed to load album photos:', err);
      toast.error("Couldn't load album photos. Try again.");
    }
  };

  const handleSetCoverPhoto = async (photoId: number) => {
    if (!selectedAlbum) return;

    try {
      await photoService.updateAlbum(selectedAlbum.id, {
        coverPhotoId: photoId,
      });
      toast.success('Cover photo updated');
      setShowCoverSelector(false);
      setSelectedAlbum(null);
      setAlbumPhotos([]);
      albumPagination.loadPage(albumPagination.currentPage);
    } catch (err) {
      console.error('Failed to set cover photo:', err);
      toast.error("Couldn't set cover photo. Try again.");
    }
  };

  const closeCoverSelector = () => {
    setShowCoverSelector(false);
    setSelectedAlbum(null);
    setAlbumPhotos([]);
  };

  if (albumPagination.isLoadingInitial) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <LoadingSpinner.FullPage message="Loading albums…" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <PageHeader
          size="compact"
          title="Photo albums"
          backLink={{ label: "← Back to trip", href: `/trips/${tripId}` }}
          action={{
            label: showCreateForm ? 'Cancel' : 'Create album',
            icon: showCreateForm ? 'close' : 'add',
            onClick: () => setShowCreateForm(!showCreateForm),
          }}
        />

        {showCreateForm && (
          <div className="panel mb-4">
            <h2 className="font-display text-lg font-semibold text-charcoal dark:text-white mb-4">Create new album</h2>
            <form onSubmit={handleCreateAlbum} className="space-y-4">
              <div>
                <label htmlFor="album-name" className="label">
                  Album name *
                </label>
              <input
                id="album-name"
                type="text"
                value={albumName}
                onChange={(e) => setAlbumName(e.target.value)}
                className="input"
                placeholder="Summer Adventures"
                required
              />
            </div>

            <div>
              <label htmlFor="album-description" className="label">
                Description
              </label>
              <textarea
                id="album-description"
                value={albumDescription}
                onChange={(e) => setAlbumDescription(e.target.value)}
                rows={3}
                className="input"
                placeholder="A collection of our best summer moments…"
              />
            </div>

            <button type="submit" className="btn btn-primary btn-sm">
              Create album
            </button>
          </form>
        </div>
      )}

      {albumPagination.isEmpty ? (
        <EmptyState
          icon="album"
          message="No albums yet"
          subMessage="Create an album to group your photos."
          actionLabel="Create album"
          onAction={() => setShowCreateForm(true)}
        />
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {albumPagination.items.map((album) => (
            <div
              key={album.id}
              className="panel !p-0 overflow-hidden"
            >
              <div
                className="h-48 bg-cream dark:bg-navy-900 cursor-pointer relative focus-ring focus-visible:ring-inset"
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/trips/${tripId}/albums/${album.id}`)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/trips/${tripId}/albums/${album.id}`); } }}
              >
                {getCoverPhotoUrl(album) ? (
                  <img
                    src={getCoverPhotoUrl(album)!}
                    alt={album.name}
                    className="w-full h-full object-cover"
                    width={400}
                    height={300}
                    loading="lazy"
                  />
                ) : failedThumbnails.has(album.id) ? (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate dark:text-dusk-400 gap-2">
                    <PhotoIcon className="w-12 h-12" />
                    <p className="text-xs text-slate dark:text-dusk-400">Couldn't load</p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRetryThumbnail(album);
                      }}
                      className="btn btn-secondary btn-sm"
                    >
                      <Icon name="refresh" size={14} />
                      Retry
                    </button>
                  </div>
                ) : album.coverPhoto?.source === "immich" && album.coverPhoto?.thumbnailPath ? (
                  <div className="w-full h-full flex items-center justify-center">
                    <LoadingSpinner size="sm" />
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate dark:text-dusk-400">
                    <PhotoIcon className="w-16 h-16" />
                  </div>
                )}
              </div>

              <div className="p-4">
                <h3
                  className="font-display font-semibold text-base text-charcoal dark:text-white mb-1 break-words line-clamp-2"
                >
                  <button
                    type="button"
                    className="focus-ring rounded cursor-pointer hover:text-primary-700 dark:hover:text-teal-300 bg-transparent border-none p-0 text-left font-inherit text-inherit"
                    onClick={() => navigate(`/trips/${tripId}/albums/${album.id}`)}
                  >
                    {album.name}
                  </button>
                </h3>
                {album.description && (
                  <p className="text-slate dark:text-dusk-400 text-sm mb-2 line-clamp-2 break-words">
                    {stripMarkdown(album.description)}
                  </p>
                )}
                <p className="text-slate dark:text-dusk-400 text-sm tabular-nums mb-4">
                  {album._count?.photoAssignments || 0} photos
                </p>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => navigate(`/trips/${tripId}/albums/${album.id}`)}
                    className="btn btn-secondary btn-sm w-full"
                  >
                    View album
                  </button>
                  <div className="flex gap-2 items-center">
                    {parsedTripId && (
                      <LinkButton
                        tripId={parsedTripId}
                        entityType="PHOTO_ALBUM"
                        entityId={album.id}
                        linkSummary={getLinkSummary('PHOTO_ALBUM', album.id)}
                        onUpdate={() => {
                          invalidateLinkSummary();
                          albumPagination.loadPage(albumPagination.currentPage);
                        }}
                        size="sm"
                      />
                    )}
                    <button
                      onClick={() => handleOpenCoverSelector(album)}
                      className="btn btn-secondary btn-sm flex-1"
                      disabled={!album._count?.photoAssignments || album._count.photoAssignments === 0}
                    >
                      Set cover
                    </button>
                    <button
                      onClick={() => handleDeleteAlbum(album.id)}
                      className="btn-link-danger-sm"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Pagination Controls */}
        <Pagination
          currentPage={albumPagination.currentPage}
          totalPages={albumPagination.totalPages}
          pageNumbers={albumPagination.pageNumbers}
          onPageChange={albumPagination.goToPage}
          onPrevious={albumPagination.previousPage}
          onNext={albumPagination.nextPage}
          hasPreviousPage={albumPagination.hasPreviousPage}
          hasNextPage={albumPagination.hasNextPage}
          loading={albumPagination.loading}
          rangeStart={albumPagination.rangeStart}
          rangeEnd={albumPagination.rangeEnd}
          total={albumPagination.total}
          className="mt-8"
        />
        </>
      )}

      {/* Cover Photo Selector Modal */}
      {selectedAlbum && (
        <Modal
          isOpen={showCoverSelector}
          onClose={closeCoverSelector}
          title="Set cover photo"
          maxWidth="4xl"
          footer={
            <button type="button" onClick={closeCoverSelector} className="btn btn-secondary btn-sm">
              Cancel
            </button>
          }
        >
          <p className="mb-4 text-sm text-slate dark:text-dusk-400">
            Select a photo to use as the album cover
          </p>
          {albumPhotos.length === 0 ? (
            <EmptyState.Compact icon="photo" message="No photos in this album yet" />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-4">
              {albumPhotos.map((photo) => {
                const isCurrentCover = selectedAlbum.coverPhotoId === photo.id;
                let photoUrl: string | null = null;

                if (photo.source === "immich") {
                  photoUrl = thumbnailCache[photo.id] || null;
                } else {
                  photoUrl = getFullAssetUrl(photo.thumbnailPath);
                }

                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => handleSetCoverPhoto(photo.id)}
                    className={`focus-ring relative aspect-square rounded-lg overflow-hidden border-4 transition-all ${
                      isCurrentCover
                        ? "border-primary-500 ring-2 ring-primary-500 dark:border-gold dark:ring-gold"
                        : "border-transparent hover:border-primary-300 dark:hover:border-gold/40"
                    }`}
                  >
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={photo.caption || "Photo"}
                        className="w-full h-full object-cover"
                        width={200}
                        height={200}
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full bg-cream dark:bg-navy-900 flex items-center justify-center">
                        <LoadingSpinner size="sm" />
                      </div>
                    )}
                    {isCurrentCover && (
                      <div className="absolute inset-0 bg-primary-500 bg-opacity-20 flex items-center justify-center">
                        <div className="bg-primary-700 text-white text-xs px-2 py-1 rounded-full font-semibold">
                          Current cover
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </Modal>
      )}

        <ConfirmDialogComponent />
      </div>
    </div>
  );
}
