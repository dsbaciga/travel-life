import { useState, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import type { Photo } from "../types/photo";
import photoService from "../services/photo.service";
import { getFullAssetUrl } from "../lib/config";
import { getAccessToken } from "../lib/axios";
import ProgressiveImage from "./ProgressiveImage";
import Icon from "./ui/Icon";
import Modal from "./Modal";
import LoadingSpinner from "./LoadingSpinner";
import EmptyState from "./EmptyState";

interface AddPhotosToAlbumModalProps {
  tripId: number;
  albumId: number;
  albumName: string;
  existingPhotoIds: Set<number>;
  onClose: () => void;
  onPhotosAdded: () => void;
}

interface ThumbnailCache {
  [photoId: number]: string;
}

export default function AddPhotosToAlbumModal({
  tripId,
  albumId,
  albumName,
  existingPhotoIds,
  onClose,
  onPhotosAdded,
}: AddPhotosToAlbumModalProps) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<number>>(
    new Set()
  );
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(
    null
  );
  const [isAdding, setIsAdding] = useState(false);
  const [thumbnailCache, setThumbnailCache] = useState<ThumbnailCache>({});
  const fetchingPhotos = useRef<Set<number>>(new Set());
  const thumbnailCacheRef = useRef<ThumbnailCache>({});

  // Keep cache ref in sync with state
  useEffect(() => {
    thumbnailCacheRef.current = thumbnailCache;
  }, [thumbnailCache]);

  // Load all photos from the trip (excluding those already in the album)
  useEffect(() => {
    const loadPhotos = async () => {
      try {
        setLoading(true);
        setLoadError(false);
        // Load all photos at once for this modal
        const result = await photoService.getPhotosByTrip(tripId, {
          skip: 0,
          take: 1000, // Load up to 1000 photos
        });

        // Filter out photos already in the album
        const availablePhotos = result.photos.filter(
          (p) => !existingPhotoIds.has(p.id)
        );
        setPhotos(availablePhotos);
      } catch (error) {
        console.error("Failed to load photos:", error);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };

    loadPhotos();
  }, [tripId, existingPhotoIds, reloadKey]);

  // Load thumbnails for Immich photos
  useEffect(() => {
    const loadThumbnails = async () => {
      const token = getAccessToken();
      if (!token) return;

      for (const photo of photos) {
        if (
          thumbnailCache[photo.id] ||
          fetchingPhotos.current.has(photo.id) ||
          photo.source !== "immich" ||
          !photo.thumbnailPath
        ) {
          continue;
        }

        fetchingPhotos.current.add(photo.id);

        try {
          const fullUrl = getFullAssetUrl(photo.thumbnailPath);
          if (!fullUrl) continue;

          const response = await fetch(fullUrl, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (!response.ok) {
            fetchingPhotos.current.delete(photo.id);
            continue;
          }

          const blob = await response.blob();
          const blobUrl = URL.createObjectURL(blob);

          setThumbnailCache((prev) => ({
            ...prev,
            [photo.id]: blobUrl,
          }));

          fetchingPhotos.current.delete(photo.id);
        } catch (error) {
          console.error(`Error loading thumbnail for photo ${photo.id}:`, error);
          fetchingPhotos.current.delete(photo.id);
        }
      }
    };

    if (photos.length > 0) {
      loadThumbnails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos]); // thumbnailCache excluded to avoid infinite loop

  // Cleanup blob URLs on unmount
  useEffect(() => {
    const currentFetchingPhotos = fetchingPhotos.current;
    return () => {
      Object.values(thumbnailCacheRef.current).forEach((url) =>
        URL.revokeObjectURL(url)
      );
      currentFetchingPhotos.clear();
    };
  }, []);

  const getThumbnailUrl = (photo: Photo): string | null => {
    if (photo.source === "local" && photo.thumbnailPath) {
      return getFullAssetUrl(photo.thumbnailPath);
    }
    if (photo.source === "immich") {
      return thumbnailCache[photo.id] || null;
    }
    return null;
  };

  const togglePhotoSelection = (photoId: number, shiftKey: boolean = false) => {
    const photoIndex = photos.findIndex((p) => p.id === photoId);

    if (shiftKey && lastSelectedIndex !== null) {
      const newSelection = new Set(selectedPhotoIds);
      const start = Math.min(lastSelectedIndex, photoIndex);
      const end = Math.max(lastSelectedIndex, photoIndex);

      for (let i = start; i <= end; i++) {
        newSelection.add(photos[i].id);
      }

      setSelectedPhotoIds(newSelection);
      setLastSelectedIndex(photoIndex);
    } else {
      const newSelection = new Set(selectedPhotoIds);
      if (newSelection.has(photoId)) {
        newSelection.delete(photoId);
      } else {
        newSelection.add(photoId);
      }
      setSelectedPhotoIds(newSelection);
      setLastSelectedIndex(photoIndex);
    }
  };

  const selectAll = () => {
    setSelectedPhotoIds(new Set(photos.map((p) => p.id)));
  };

  const deselectAll = () => {
    setSelectedPhotoIds(new Set());
    setLastSelectedIndex(null);
  };

  const handleAddToAlbum = async () => {
    if (selectedPhotoIds.size === 0) return;

    try {
      setIsAdding(true);
      await photoService.addPhotosToAlbum(albumId, {
        photoIds: Array.from(selectedPhotoIds),
      });
      onPhotosAdded();
      onClose();
    } catch (error) {
      console.error("Failed to add photos to album:", error);
      toast.error("Couldn't add photos to album. Try again.");
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Add photos to album"
      maxWidth="4xl"
      footer={
        <div className="flex w-full items-center justify-between">
          <p className="hidden text-sm text-slate dark:text-dusk-400 sm:block">
            Tip: Hold Shift and click to select a range of photos
          </p>
          <div className="ml-auto flex gap-2">
            <button onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button
              onClick={handleAddToAlbum}
              disabled={selectedPhotoIds.size === 0 || isAdding}
              className="btn btn-primary"
            >
              {isAdding
                ? "Adding…"
                : `Add ${selectedPhotoIds.size} photo${
                    selectedPhotoIds.size !== 1 ? "s" : ""
                  }`}
            </button>
          </div>
        </div>
      }
    >
      <p className="mb-4 text-sm text-slate dark:text-dusk-400">
        Select photos to add to "{albumName}"
      </p>
      <div>
        {/* Selection Toolbar */}
        <div className="mb-4 flex items-center gap-3">
          {/* Selection Status Badge */}
          <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-sm font-medium ${
            selectedPhotoIds.size > 0
              ? "bg-primary-100 dark:bg-gold/15 text-primary-800 dark:text-gold"
              : "bg-parchment dark:bg-dusk-700 text-slate dark:text-dusk-400"
          }`}>
            <Icon name="photo" size={16} className="mr-1.5" />
            {selectedPhotoIds.size} of {photos.length} selected
          </span>

          {/* Selection Controls */}
          <div className="inline-flex items-center rounded-lg border border-warm-gray dark:border-dusk-700 bg-white dark:bg-dusk-800 shadow-sm ml-auto">
            <button
              onClick={selectAll}
              className="focus-ring px-3 py-2 text-sm font-medium text-charcoal dark:text-dusk-300 hover:bg-parchment dark:hover:bg-dusk-700 rounded-l-lg transition-colors"
              title={`Select all ${photos.length} photos`}
            >
              All
            </button>
            {selectedPhotoIds.size > 0 && (
              <>
                <span className="w-px h-6 bg-warm-gray dark:bg-dusk-700"></span>
                <button
                  onClick={deselectAll}
                  className="focus-ring px-3 py-2 text-sm font-medium text-charcoal dark:text-dusk-300 hover:bg-parchment dark:hover:bg-dusk-700 rounded-r-lg transition-colors"
                  title="Deselect all photos"
                >
                  None
                </button>
              </>
            )}
          </div>
        </div>

        {/* Photo Grid */}
        <div>
          {loading ? (
            <LoadingSpinner.FullPage message="Loading photos…" />
          ) : loadError ? (
            <div className="py-12 text-center" role="alert">
              <p className="mb-3 text-red-600 dark:text-red-400">
                Couldn&apos;t load your photos. Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="btn btn-secondary"
              >
                Try again
              </button>
            </div>
          ) : photos.length === 0 ? (
            <EmptyState
              icon="photo"
              message="No photos available"
              subMessage="All photos are already in this album."
            />
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
              {photos.map((photo) => {
                const thumbnailUrl = getThumbnailUrl(photo);
                const isSelected = selectedPhotoIds.has(photo.id);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={photo.caption ? `Select ${photo.caption}` : `Select photo ${photo.id}`}
                    className={`focus-ring relative aspect-square cursor-pointer rounded-lg overflow-hidden transition-all duration-200 text-left ${
                      isSelected
                        ? "ring-4 ring-primary-500 dark:ring-gold scale-95"
                        : "hover:ring-2 hover:ring-dusk-300 dark:hover:ring-dusk-600"
                    }`}
                    onClick={(e) => togglePhotoSelection(photo.id, e.shiftKey)}
                  >
                    {thumbnailUrl ? (
                      <ProgressiveImage
                        src={thumbnailUrl}
                        alt={photo.caption || "Photo"}
                        aspectRatio="1/1"
                        lazy={true}
                        rootMargin="200px"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-parchment dark:bg-dusk-700 text-slate dark:text-dusk-400">
                        <Icon name="photo" size={32} />
                      </div>
                    )}

                    {/* Selection checkbox */}
                    <div className="absolute top-2 left-2" aria-hidden="true">
                      <div
                        className={`w-6 h-6 rounded-md border-2 flex items-center justify-center transition-all ${
                          isSelected
                            ? "bg-primary-600 dark:bg-gold border-primary-600 dark:border-gold"
                            : "bg-white/80 dark:bg-dusk-800/80 border-warm-gray dark:border-dusk-600 backdrop-blur-sm"
                        }`}
                      >
                        {isSelected && (
                          <Icon name="check" size={16} className="text-white" />
                        )}
                      </div>
                    </div>

                    {/* Photo info overlay on hover */}
                    {photo.caption && (
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 opacity-0 hover:opacity-100 transition-opacity">
                        <p className="text-white text-xs truncate">
                          {photo.caption}
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
