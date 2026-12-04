import { useCallback, useEffect, useState, useId, useRef } from "react";
import { useParams, Link } from "react-router";
import type { AlbumWithPhotos, Photo } from "../types/photo";
import type { Trip } from "../types/trip";
import photoService from "../services/photo.service";
import tripService from "../services/trip.service";
import PhotoGallery from "../components/PhotoGallery";
import { useTripEditAccess } from "../hooks/useTripEditAccess";
import Breadcrumbs from "../components/Breadcrumbs";
import LinkButton from "../components/LinkButton";
import LinkedEntitiesDisplay from "../components/LinkedEntitiesDisplay";
import { usePagedPagination } from "../hooks/usePagedPagination";
import Pagination from "../components/Pagination";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { useTripLinkSummary } from "../hooks/useTripLinkSummary";
import { getFullAssetUrl } from "../lib/config";
import { getAccessToken } from "../lib/axios";
import MarkdownRenderer from "../components/MarkdownRenderer";
import toast from "react-hot-toast";
import Icon from "../components/ui/Icon";
import Modal from "../components/Modal";
import LoadingSpinner from "../components/LoadingSpinner";
import EmptyState from "../components/EmptyState";

export default function AlbumDetailPage() {
  const { tripId, albumId } = useParams<{ tripId: string; albumId: string }>();
  const { ConfirmDialogComponent } = useConfirmDialog();
  const parsedTripId = tripId ? parseInt(tripId) : undefined;
  const { canEdit: canEditTrip } = useTripEditAccess(parsedTripId);
  const { getLinkSummary, invalidate: invalidateLinkSummary } = useTripLinkSummary(parsedTripId);
  const [album, setAlbum] = useState<AlbumWithPhotos | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditMode, setIsEditMode] = useState(false);
  const [albumName, setAlbumName] = useState("");
  const [albumDescription, setAlbumDescription] = useState("");
  const [trip, setTrip] = useState<Trip | null>(null);
  const [showPhotoSelector, setShowPhotoSelector] = useState(false);
  const [availablePhotos, setAvailablePhotos] = useState<Photo[]>([]);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<number>>(new Set());
  const [isAddingPhotos, setIsAddingPhotos] = useState(false);
  const [thumbnailCache, setThumbnailCache] = useState<{ [key: number]: string }>({});
  const blobUrlsRef = useRef<string[]>([]);
  const thumbnailCacheRef = useRef(thumbnailCache);
  thumbnailCacheRef.current = thumbnailCache;

  useEffect(() => {
    const loadThumbnails = async () => {
      const token = getAccessToken();
      if (!token) return;

      const currentCache = thumbnailCacheRef.current;
      const newUrls: { [key: number]: string } = {};
      const newBlobUrls: string[] = [];

      for (const photo of availablePhotos) {
        if (photo.source !== "immich" || !photo.thumbnailPath || currentCache[photo.id]) {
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
          console.error(`Failed to load selection thumbnail for photo ${photo.id}:`, error);
        }
      }

      if (Object.keys(newUrls).length > 0) {
        blobUrlsRef.current = [...blobUrlsRef.current, ...newBlobUrls];
        setThumbnailCache(prev => ({ ...prev, ...newUrls }));
      }
    };

    if (showPhotoSelector && availablePhotos.length > 0) {
      loadThumbnails();
    }
  }, [availablePhotos, showPhotoSelector]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
      blobUrlsRef.current = [];
    };
  }, []);
  const albumNameId = useId();
  const albumDescriptionId = useId();

  // Photo sorting state
  const sortByRef = useRef<string>("date");
  const sortOrderRef = useRef<string>("desc");

  // Paged pagination hook for album photos - replaces items instead of accumulating
  const photosPagination = usePagedPagination<Photo>(
    async (skip, take) => {
      if (!albumId) return { items: [], total: 0, hasMore: false };

      const data = await photoService.getAlbumById(parseInt(albumId), {
        skip,
        take,
        sortBy: sortByRef.current,
        sortOrder: sortOrderRef.current,
      });

      return {
        items: data.photos.map(p => p.photo),
        total: data.total || 0,
        hasMore: data.hasMore || false,
      };
    },
    { pageSize: 40 }
  );

  const paginationRef = useRef(photosPagination);
  paginationRef.current = photosPagination;

  const loadTripData = useCallback(async () => {
    if (!tripId) return;
    try {
      const tripData = await tripService.getTripById(parseInt(tripId));
      setTrip(tripData);
    } catch (err) {
      console.error("Failed to load trip data:", err);
    }
  }, [tripId]);

  const loadAlbum = useCallback(async () => {
    if (!albumId) return;

    setIsLoading(true);

    try {
      const data = await photoService.getAlbumById(parseInt(albumId), {
        skip: 0,
        take: 40,
      });

      setAlbum(data);
      setAlbumName(data.name);
      setAlbumDescription(data.description || "");
    } catch (err) {
      console.error("Failed to load album:", err);
    } finally {
      setIsLoading(false);
      paginationRef.current.loadInitial();
    }
  }, [albumId]);

  useEffect(() => {
    paginationRef.current.clear();
    loadTripData();
    loadAlbum();
  }, [loadTripData, loadAlbum]);

  const handleUpdateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumId || !albumName.trim()) return;

    try {
      await photoService.updateAlbum(parseInt(albumId), {
        name: albumName,
        description: albumDescription || null,
      });

      setIsEditMode(false);
      loadAlbum();
      toast.success("Album updated");
    } catch {
      toast.error("Couldn't update album. Try again.");
    }
  };

  const loadAvailablePhotos = async () => {
    if (!tripId || !albumId) return;

    try {
      // Get all photos for the trip
      const result = await photoService.getPhotosByTrip(parseInt(tripId));

      // Get current album photo IDs
      const currentPhotoIds = new Set(
        photosPagination.items.map(p => p.id)
      );

      // Filter out photos already in the album
      const available = result.photos.filter(p => !currentPhotoIds.has(p.id));
      setAvailablePhotos(available);
    } catch (err) {
      console.error("Failed to load available photos:", err);
      toast.error("Couldn't load photos. Try again.");
    }
  };

  const handleOpenPhotoSelector = () => {
    setShowPhotoSelector(true);
    setSelectedPhotoIds(new Set());
    loadAvailablePhotos();
  };

  const togglePhotoSelection = (photoId: number) => {
    const newSelection = new Set(selectedPhotoIds);
    if (newSelection.has(photoId)) {
      newSelection.delete(photoId);
    } else {
      newSelection.add(photoId);
    }
    setSelectedPhotoIds(newSelection);
  };

  const handleAddSelectedPhotos = async () => {
    if (!albumId || selectedPhotoIds.size === 0) return;

    try {
      setIsAddingPhotos(true);
      await photoService.addPhotosToAlbum(parseInt(albumId), {
        photoIds: Array.from(selectedPhotoIds),
      });

      toast.success(`Added ${selectedPhotoIds.size} photo(s) to album`);
      setShowPhotoSelector(false);
      setSelectedPhotoIds(new Set());

      // Reload album to show new photos
      photosPagination.clear();
      await loadAlbum();
    } catch (err) {
      console.error("Failed to add photos:", err);
      toast.error("Couldn't add photos to album. Try again.");
    } finally {
      setIsAddingPhotos(false);
    }
  };

  const handleSetCoverPhoto = async (photoId: number) => {
    if (!albumId) return;
    try {
      await photoService.updateAlbum(parseInt(albumId), {
        coverPhotoId: photoId,
      });
      toast.success("Cover photo updated");
      await loadAlbum();
    } catch (err) {
      console.error("Failed to set cover photo", err);
      toast.error("Couldn't set cover photo. Try again.");
    }
  };

  const handlePhotoSortChange = (sortBy: string, sortOrder: string) => {
    sortByRef.current = sortBy;
    sortOrderRef.current = sortOrder;

    // Reload photos with new sort
    photosPagination.clear();
    photosPagination.loadInitial();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-parchment dark:bg-dusk-900">
        <div className="max-w-[1600px] mx-auto px-6 py-8">
          <LoadingSpinner.FullPage message="Loading album…" />
        </div>
      </div>
    );
  }

  if (!album) {
    return (
      <div className="min-h-screen bg-parchment dark:bg-dusk-900">
        <div className="max-w-[1600px] mx-auto px-6 py-8">
          <EmptyState
            icon="album"
            message="We can't find that album"
            subMessage="It may have been deleted."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-parchment dark:bg-dusk-900">
      <div className="max-w-[1600px] mx-auto px-6 py-8">
        <div className="[@media(pointer:coarse)]:[&_a]:inline-flex [@media(pointer:coarse)]:[&_a]:items-center [@media(pointer:coarse)]:[&_a]:min-h-[44px]">
          <Breadcrumbs
            items={[
              { label: 'Trips', href: '/trips' },
              { label: trip?.title || 'Trip', href: `/trips/${tripId}` },
              { label: album.name }
            ]}
          />
        </div>

        {isEditMode ? (
          <div className="card mb-8">
            <h2 className="font-display text-xl font-semibold text-charcoal dark:text-warm-gray mb-4">
              Edit album
            </h2>
            <form onSubmit={handleUpdateAlbum} className="space-y-4">
              <div>
                <label
                  htmlFor={albumNameId}
                  className="label"
                >
                  Album name *
                </label>
                <input
                  type="text"
                  id={albumNameId}
                  value={albumName}
                  onChange={(e) => setAlbumName(e.target.value)}
                  className="input"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor={albumDescriptionId}
                  className="label"
                >
                  Description
                </label>
                <textarea
                  id={albumDescriptionId}
                  value={albumDescription}
                  onChange={(e) => setAlbumDescription(e.target.value)}
                  rows={3}
                  className="input"
                />
              </div>

              {/* Entity Linking Info */}
              <div className="bg-primary-50 dark:bg-gold/10 border border-primary-200 dark:border-gold/25 rounded-lg p-3">
                <p className="text-sm text-primary-800 dark:text-accent-200">
                  <Icon name="lightbulb" size={16} className="align-text-bottom" /> Use the link button in the album header to connect this album to places, activities, and other trip entities.
                </p>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="btn btn-primary">
                  Save changes
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditMode(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="card mb-8">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
              <div className="flex-1 min-w-0">
                <h1 className="font-display text-3xl font-bold text-charcoal dark:text-warm-gray mb-2 break-words">
                  {album.name}
                </h1>
                {album.description && (
                  <div className="text-slate dark:text-dusk-400 mb-4">
                    <MarkdownRenderer content={album.description} />
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <p className="text-slate dark:text-dusk-400">
                    {photosPagination.total} photo
                    {photosPagination.total !== 1 ? "s" : ""}
                  </p>
                  {tripId && albumId && (
                    <LinkButton
                      tripId={parseInt(tripId)}
                      entityType="PHOTO_ALBUM"
                      entityId={parseInt(albumId)}
                      linkSummary={getLinkSummary('PHOTO_ALBUM', parseInt(albumId))}
                      onUpdate={() => {
                        invalidateLinkSummary();
                        loadAlbum();
                      }}
                      size="sm"
                    />
                  )}
                </div>

                {/* Linked Entities */}
                {tripId && albumId && (
                  <LinkedEntitiesDisplay
                    tripId={parseInt(tripId)}
                    entityType="PHOTO_ALBUM"
                    entityId={parseInt(albumId)}
                    excludeTypes={['PHOTO']}
                    compact
                  />
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 sm:flex-shrink-0 items-center">
                <button
                  onClick={handleOpenPhotoSelector}
                  className="btn btn-primary w-full sm:w-auto"
                >
                  <Icon name="add" size={20} />
                  Add photos
                </button>
                <LinkButton
                  tripId={parseInt(tripId!)}
                  entityType="PHOTO_ALBUM"
                  entityId={parseInt(albumId!)}
                  linkSummary={getLinkSummary('PHOTO_ALBUM', parseInt(albumId!))}
                  onUpdate={() => {
                    invalidateLinkSummary();
                    loadAlbum();
                  }}
                  size="md"
                />
                <button
                  onClick={() => setIsEditMode(true)}
                  className="btn btn-secondary w-full sm:w-auto"
                >
                  Edit album
                </button>
              </div>
            </div>
          </div>
        )}

        {photosPagination.items.length === 0 ? (
          <div className="card text-center py-12">
            <EmptyState.Compact icon="photo" message="No photos in this album yet" />
            <div className="flex gap-3 justify-center">
              <button
                onClick={handleOpenPhotoSelector}
                className="btn btn-primary"
              >
                <Icon name="add" size={20} />
                Add photos
              </button>
              <Link
                to={`/trips/${tripId}`}
                className="btn btn-secondary"
              >
                Go to trip gallery
              </Link>
            </div>
          </div>
        ) : (
          <div className="card">
            <PhotoGallery
              photos={photosPagination.items}
              canEdit={canEditTrip}
              onPhotoDeleted={() => loadAlbum()}
              onPhotoUpdated={() => loadAlbum()}
              coverPhotoId={album.coverPhotoId}
              onSetCoverPhoto={handleSetCoverPhoto}
              onSortChange={handlePhotoSortChange}
              initialSortBy={sortByRef.current}
              initialSortOrder={sortOrderRef.current}
              tripId={tripId ? parseInt(tripId) : undefined}
            />

            {/* Pagination controls */}
            <div className="mt-6">
              <Pagination
                currentPage={photosPagination.currentPage}
                totalPages={photosPagination.totalPages}
                pageNumbers={photosPagination.pageNumbers}
                onPageChange={photosPagination.goToPage}
                onPrevious={photosPagination.previousPage}
                onNext={photosPagination.nextPage}
                hasPreviousPage={photosPagination.hasPreviousPage}
                hasNextPage={photosPagination.hasNextPage}
                loading={photosPagination.loading}
                rangeStart={photosPagination.rangeStart}
                rangeEnd={photosPagination.rangeEnd}
                total={photosPagination.total}
              />
            </div>

            {/* Debug info */}
            <div className="mt-4 text-xs text-slate dark:text-dusk-400 text-center">
              Page {photosPagination.currentPage}/{photosPagination.totalPages} | Photos: {photosPagination.items.length}/{photosPagination.total}
            </div>
          </div>
        )}

        {/* Photo Selector Modal */}
        <Modal
          isOpen={showPhotoSelector}
          onClose={() => setShowPhotoSelector(false)}
          title="Add photos to album"
          maxWidth="6xl"
          footer={
            <div className="flex w-full flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => {
                  if (selectedPhotoIds.size === availablePhotos.length) {
                    setSelectedPhotoIds(new Set());
                  } else {
                    setSelectedPhotoIds(new Set(availablePhotos.map(p => p.id)));
                  }
                }}
                className="btn-link-sm self-start whitespace-nowrap sm:self-auto"
              >
                {selectedPhotoIds.size === availablePhotos.length ? "Deselect all" : "Select all"}
              </button>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowPhotoSelector(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddSelectedPhotos}
                  disabled={selectedPhotoIds.size === 0 || isAddingPhotos}
                  className="btn btn-primary"
                >
                  {isAddingPhotos
                    ? "Adding…"
                    : `Add ${selectedPhotoIds.size} photo${selectedPhotoIds.size !== 1 ? 's' : ''}`}
                </button>
              </div>
            </div>
          }
        >
          <p className="mb-4 text-sm text-slate dark:text-dusk-400">
            {selectedPhotoIds.size} photo{selectedPhotoIds.size !== 1 ? 's' : ''} selected
          </p>
          {availablePhotos.length === 0 ? (
            <EmptyState.Compact icon="photo" message="No more photos available to add to this album" />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
              {availablePhotos.map((photo) => {
                const isSelected = selectedPhotoIds.has(photo.id);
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
                    onClick={() => togglePhotoSelection(photo.id)}
                    className={`focus-ring relative aspect-square rounded-lg overflow-hidden border-4 transition-all ${
                      isSelected
                        ? "border-primary-500 ring-2 ring-primary-500 dark:border-gold dark:ring-gold"
                        : "border-transparent hover:border-warm-gray dark:hover:border-dusk-600"
                    }`}
                  >
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={photo.caption || "Photo"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-warm-gray dark:bg-dusk-700 flex items-center justify-center">
                        <LoadingSpinner size="sm" />
                      </div>
                    )}
                    {isSelected && (
                      <div className="absolute inset-0 bg-primary-500 bg-opacity-30 flex items-center justify-center">
                        <Icon name="check" size={32} className="text-white" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </Modal>

        <ConfirmDialogComponent />
      </div>
    </div>
  );
}

