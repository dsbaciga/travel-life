import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Photo, PhotoAlbum } from "../types/photo";
import photoService, {
  type PhotoSortField,
  type PhotoSortOrder,
} from "../services/photo.service";
import toast from "react-hot-toast";
import { getFullAssetUrl } from "../lib/config";
import { getAccessToken } from "../lib/axios";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import PhotoLightbox from "./PhotoLightbox";
import EntityPickerModal from "./EntityPickerModal";
import BatchPhotoToolbar from "./BatchPhotoToolbar";
import BatchPlaceModal from "./BatchPlaceModal";
import { useInvalidatePlaces } from "../hooks/usePlaces";
import EmptyState, { EmptyIllustrations } from "./EmptyState";
import {
  MAX_THUMBNAIL_RETRIES,
  VIRTUALIZATION_THRESHOLD,
  VIRTUAL_GRID_COLUMNS,
  VIRTUAL_OVERSCAN,
  VIRTUAL_ROW_HEIGHT,
  delay,
  fetchWithRetry,
  normalizePhotoSortField,
  normalizePhotoSortOrder,
} from "./photo-gallery/photoGalleryUtils";
import { PhotoGridItem, PhotoListItem } from "./photo-gallery/PhotoGridItem";
import PhotoGalleryToolbar from "./photo-gallery/PhotoGalleryToolbar";
import AlbumSelectModal from "./photo-gallery/AlbumSelectModal";
import { debugLogger } from "../utils/debugLogger";

/**
 * PhotoGallery displays a collection of photos in grid or list view with
 * support for both local uploads and Immich-sourced photos. Provides batch
 * selection, album management, entity linking, and photo editing capabilities.
 *
 * Features:
 * - Grid and list view modes
 * - Sorting by date, name, or location
 * - Batch selection with shift-click range selection
 * - Add photos to existing or new albums
 * - Remove photos from current album
 * - Bulk delete selected photos
 * - Entity linking (link photos to locations, activities, etc.)
 * - Cover photo designation
 * - Immich thumbnail caching with retry logic for rate limiting
 * - Video support with duration display
 * - Photo lightbox with edit capabilities
 *
 * @param props - Component props
 * @param props.photos - Array of photos to display
 * @param props.albums - Optional array of available albums for batch operations
 * @param props.onPhotoDeleted - Callback when a photo is deleted
 * @param props.onPhotoUpdated - Callback when a photo is edited (caption, date)
 * @param props.onSetCoverPhoto - Callback to set a photo as album/trip cover
 * @param props.onPhotosAddedToAlbum - Callback when photos are added to an album
 * @param props.coverPhotoId - ID of the current cover photo (shows badge)
 * @param props.totalPhotosInView - Total photo count for "Select All" functionality
 * @param props.onLoadAllPhotos - Callback to load all photos (for selecting all)
 * @param props.currentAlbumId - ID of current album (enables "Remove from album")
 * @param props.onPhotosRemovedFromAlbum - Callback when photos are removed from album
 * @param props.onSortChange - Callback when sort options change (for server-side sorting)
 * @param props.initialSortBy - Initial sort field ("date", "name", "location")
 * @param props.initialSortOrder - Initial sort order ("asc", "desc")
 * @param props.tripId - Trip ID for entity linking operations
 *
 * @example
 * ```tsx
 * <PhotoGallery
 *   photos={albumPhotos}
 *   albums={tripAlbums}
 *   coverPhotoId={album.coverPhotoId}
 *   currentAlbumId={album.id}
 *   onPhotoDeleted={() => refetch()}
 *   onPhotoUpdated={() => refetch()}
 *   onSetCoverPhoto={(id) => setCover(id)}
 *   tripId={tripId}
 * />
 * ```
 */
interface PhotoGalleryProps {
  photos: Photo[];
  /**
   * Open this photo in the lightbox once (the `?photo=` deep link from global search). It is found
   * in `photos` or fetched when it is on a page that is not loaded. `onOpenPhotoHandled` is called
   * when done so the caller can drop the param.
   */
  openPhotoId?: number | null;
  onOpenPhotoHandled?: () => void;
  albums?: PhotoAlbum[];
  onPhotoDeleted?: () => void;
  onPhotoUpdated?: () => void;
  onSetCoverPhoto?: (photoId: number) => void;
  onPhotosAddedToAlbum?: () => void;
  coverPhotoId?: number | null;
  totalPhotosInView?: number;
  onLoadAllPhotos?: () => Promise<void>;
  currentAlbumId?: number | null;
  onPhotosRemovedFromAlbum?: () => void;
  onSortChange?: (sortBy: PhotoSortField, sortOrder: PhotoSortOrder) => void;
  /** Called after a favorite star change has been saved to the server. */
  onFavoriteChanged?: (photoId: number, isFavorite: boolean) => void;
  /**
   * Whether the viewer may star photos. Defaults to false: starred photos show
   * a non-interactive indicator and no star button is offered. Callers pass
   * `useCanEditTrip(tripId).canEdit`, which is also false while loading so an
   * interactive star never flashes in for a view-only user.
   */
  canEdit?: boolean;
  /**
   * Controlled Favorites filter. When `onFavoritesOnlyChange` is provided the
   * parent owns the filter and is expected to pass the server-filtered list
   * (every favorite in the trip or album, paged) as `photos`. Without it the
   * gallery filters the `photos` it was given on the client, which is what
   * pre-loaded lists such as the album detail page rely on.
   */
  favoritesOnly?: boolean;
  onFavoritesOnlyChange?: (favoritesOnly: boolean) => void;
  /** Full favorites count across all pages, shown while the filter is on (controlled mode). */
  favoritesTotal?: number;
  /**
   * Optimistic star state keyed by photo id, owned by the parent so it
   * survives the gallery being remounted (filter on/off, Highlights view).
   */
  favoriteOverrides?: Record<number, boolean>;
  onFavoriteOverrideChange?: (photoId: number, value: boolean | undefined) => void;
  initialSortBy?: string;
  initialSortOrder?: string;
  tripId?: number;
}

interface ThumbnailCache {
  [photoId: number]: string; // Maps photo ID to blob URL
}

interface FailedThumbnails {
  [photoId: number]: number; // Maps photo ID to retry count
}

export default function PhotoGallery({
  photos: photosProp,
  openPhotoId = null,
  onOpenPhotoHandled,
  albums,
  onPhotoDeleted,
  onPhotoUpdated,
  onSetCoverPhoto,
  onPhotosAddedToAlbum,
  coverPhotoId,
  totalPhotosInView = 0,
  onLoadAllPhotos,
  currentAlbumId = null,
  onPhotosRemovedFromAlbum,
  onSortChange,
  onFavoriteChanged,
  canEdit = false,
  favoritesOnly: favoritesOnlyProp,
  onFavoritesOnlyChange,
  favoritesTotal,
  favoriteOverrides: favoriteOverridesProp,
  onFavoriteOverrideChange,
  initialSortBy = "date",
  initialSortOrder = "desc",
  tripId,
}: PhotoGalleryProps) {
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);

  // Deep link: open the requested photo once, from the loaded page or by fetching it.
  const handledOpenPhotoRef = useRef<number | null>(null);
  useEffect(() => {
    if (openPhotoId == null || handledOpenPhotoRef.current === openPhotoId) return;
    handledOpenPhotoRef.current = openPhotoId;
    const loaded = photosProp.find((p) => p.id === openPhotoId);
    if (loaded) {
      setSelectedPhoto(loaded);
      onOpenPhotoHandled?.();
      return;
    }
    // The ref guards re-runs, so this fetch must not be cancelled when `photosProp` changes.
    photoService
      .getPhotoById(openPhotoId)
      .then((photo) => setSelectedPhoto(photo))
      .catch(() => toast.error("That photo is no longer in this trip."))
      .finally(() => onOpenPhotoHandled?.());
  }, [openPhotoId, photosProp, onOpenPhotoHandled]);
  const invalidatePlaces = useInvalidatePlaces(tripId ?? photosProp[0]?.tripId ?? 0);
  // Optimistic favorite state keyed by photo id. The photos prop is owned by
  // the parent's pagination hook, so a star toggle is layered on top of it
  // instead of waiting for a refetch.
  const [internalOverrides, setInternalOverrides] = useState<
    Record<number, boolean>
  >({});
  const favoriteOverrides = favoriteOverridesProp ?? internalOverrides;
  const setFavoriteOverride = useCallback(
    (photoId: number, value: boolean | undefined) => {
      if (onFavoriteOverrideChange) {
        onFavoriteOverrideChange(photoId, value);
        return;
      }
      setInternalOverrides((prev) => {
        const next = { ...prev };
        if (value === undefined) delete next[photoId];
        else next[photoId] = value;
        return next;
      });
    },
    [onFavoriteOverrideChange]
  );
  const isFavoritesControlled = onFavoritesOnlyChange !== undefined;
  const [internalFavoritesOnly, setInternalFavoritesOnly] = useState(false);
  const favoritesOnly = isFavoritesControlled
    ? favoritesOnlyProp === true
    : internalFavoritesOnly;
  // A photo unstarred while open in the lightbox stays in the lightbox's
  // working list (at its old position) until the viewer navigates away or
  // closes it, so an accidental unstar can be undone with one more click.
  const [retained, setRetained] = useState<{ photo: Photo; index: number } | null>(null);

  const withFavorite = useCallback(
    (photo: Photo): Photo => {
      const override = favoriteOverrides[photo.id];
      return override === undefined || override === photo.isFavorite
        ? photo
        : { ...photo, isFavorite: override };
    },
    [favoriteOverrides]
  );

  const allPhotos = useMemo(
    () => photosProp.map(withFavorite),
    [photosProp, withFavorite]
  );
  const loadedFavoriteCount = useMemo(
    () => allPhotos.filter((p) => p.isFavorite).length,
    [allPhotos]
  );
  // Controlled: the server told us the full count. Client mode: only the
  // photos handed to us can be counted.
  const favoriteCount =
    isFavoritesControlled && favoritesOnly && favoritesTotal !== undefined
      ? Math.max(0, favoritesTotal - allPhotos.filter((p) => !p.isFavorite).length)
      : loadedFavoriteCount;
  // The grid, selection, and the lightbox all page through this list, so with
  // the Favorites filter on the lightbox only visits favorites.
  const photos = useMemo(
    () => (favoritesOnly ? allPhotos.filter((p) => p.isFavorite) : allPhotos),
    [allPhotos, favoritesOnly]
  );
  // What the lightbox pages through: the visible photos plus the one that was
  // just unstarred (see `retained`), at the position it had.
  const lightboxPhotos = useMemo(() => {
    if (!retained || photos.some((p) => p.id === retained.photo.id)) return photos;
    const list = [...photos];
    list.splice(Math.min(retained.index, list.length), 0, retained.photo);
    return list;
  }, [photos, retained]);
  const [isEditMode, setIsEditMode] = useState(false);
  // The place picked in the lightbox editor, and the batch "Set place" modal.
  const [editLocationId, setEditLocationId] = useState<number | null>(null);
  const [showBatchPlaceModal, setShowBatchPlaceModal] = useState(false);
  const [editCaption, setEditCaption] = useState("");
  const [editTakenAt, setEditTakenAt] = useState<string | null>(null);
  const [thumbnailCache, setThumbnailCache] = useState<ThumbnailCache>({});
  const [failedThumbnails, setFailedThumbnails] = useState<FailedThumbnails>({});
  const [retryTrigger, setRetryTrigger] = useState(0); // Increment to trigger retry of failed thumbnails
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<number>>(
    new Set()
  );
  const [showAlbumSelectModal, setShowAlbumSelectModal] = useState(false);
  const [isAddingToAlbum, setIsAddingToAlbum] = useState(false);
  const [showCreateAlbumForm, setShowCreateAlbumForm] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState("");
  const [newAlbumDescription, setNewAlbumDescription] = useState("");
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);

  const closeAlbumSelectModal = useCallback(() => {
    setShowAlbumSelectModal(false);
    setShowCreateAlbumForm(false);
    setNewAlbumName("");
    setNewAlbumDescription("");
  }, []);

  const [isDeletingPhotos, setIsDeletingPhotos] = useState(false);
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(
    null
  );
  const [showEntityPickerModal, setShowEntityPickerModal] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  // Must match the backend's PhotoSortBy enum exactly — the value is sent
  // straight through as `sortBy` and the query schema rejects anything else
  // with a 400. There is deliberately no "location": Photo has no location
  // relation to order by since photo→location moved to EntityLink.
  const [sortBy, setSortBy] = useState<PhotoSortField>(
    normalizePhotoSortField(initialSortBy)
  );
  const [sortOrder, setSortOrder] = useState<PhotoSortOrder>(
    normalizePhotoSortOrder(initialSortOrder)
  );
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  // Track which photos we're currently fetching to avoid duplicate requests
  const fetchingPhotos = useRef<Set<number>>(new Set());
  // Track photo IDs from previous render to detect which photos were removed
  const previousPhotoIds = useRef<Set<number>>(new Set());
  // Keep a ref to the cache for cleanup purposes (avoids stale closure issues)
  const thumbnailCacheRef = useRef<ThumbnailCache>({});
  // Same, for the retry counters. The loader below reads both through refs:
  // it *writes* to these two pieces of state, so depending on them directly
  // would re-run the effect on every fetch (the infinite loop this used to
  // suppress with an exhaustive-deps disable). Reading the ref also gives the
  // loop the latest values, so a long run does not re-fetch a thumbnail an
  // earlier iteration already cached.
  const failedThumbnailsRef = useRef<FailedThumbnails>({});

  // Keep cache ref in sync with state
  useEffect(() => {
    thumbnailCacheRef.current = thumbnailCache;
  }, [thumbnailCache]);

  useEffect(() => {
    failedThumbnailsRef.current = failedThumbnails;
  }, [failedThumbnails]);

  // Load thumbnails for Immich photos with authentication
  useEffect(() => {
    const currentPhotoIds = new Set(photosProp.map((p) => p.id));

    // Only revoke blob URLs for photos that were in the previous set but are NOT in the current set
    // Skip cleanup when current photos is empty - this preserves cache when switching views
    // (e.g., All Photos -> Unsorted (0 photos) -> All Photos)
    if (previousPhotoIds.current.size > 0 && currentPhotoIds.size > 0) {
      const removedPhotoIds = [...previousPhotoIds.current].filter(
        (id) => !currentPhotoIds.has(id)
      );
      if (removedPhotoIds.length > 0) {
        debugLogger.log("[PhotoGallery] Revoking blob URLs for removed photos", {
          component: "PhotoGallery",
          data: { removedPhotoIds },
        });
        const cacheSnapshot = thumbnailCacheRef.current;
        removedPhotoIds.forEach((id) => {
          if (cacheSnapshot[id]) {
            URL.revokeObjectURL(cacheSnapshot[id]);
          }
          fetchingPhotos.current.delete(id);
        });
        // Remove revoked entries from cache
        setThumbnailCache((prev) => {
          const newCache = { ...prev };
          removedPhotoIds.forEach((id) => delete newCache[id]);
          return newCache;
        });
      }
    }

    // Update previous photo IDs for next render (only if we have photos)
    if (currentPhotoIds.size > 0) {
      previousPhotoIds.current = currentPhotoIds;
    }

    const loadThumbnails = async () => {
      const token = getAccessToken();
      if (!token) {
        debugLogger.log("[PhotoGallery] No access token available", {
          component: "PhotoGallery",
        });
        return;
      }

      // Small delay between thumbnail fetches to avoid rate limiting
      const THUMBNAIL_FETCH_DELAY = 50; // 50ms between requests

      for (const photo of photosProp) {
        // Skip if already cached, currently fetching, or not an Immich photo
        if (
          thumbnailCacheRef.current[photo.id] ||
          fetchingPhotos.current.has(photo.id) ||
          photo.source !== "immich" ||
          !photo.thumbnailPath
        ) {
          continue;
        }

        // Check if this photo has exceeded max retry attempts
        const currentRetryCount = failedThumbnailsRef.current[photo.id] || 0;
        if (currentRetryCount >= MAX_THUMBNAIL_RETRIES) {
          continue; // Skip - already tried maximum times
        }

        // Mark as fetching
        fetchingPhotos.current.add(photo.id);

        try {
          const fullUrl = getFullAssetUrl(photo.thumbnailPath);
          if (!fullUrl) {
            fetchingPhotos.current.delete(photo.id);
            continue;
          }

          debugLogger.log(
            `[PhotoGallery] Fetching thumbnail for photo ${photo.id} (attempt ${currentRetryCount + 1}/${MAX_THUMBNAIL_RETRIES})`,
            { component: "PhotoGallery", data: { fullUrl } }
          );

          const response = await fetchWithRetry(fullUrl, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (!response.ok) {
            console.error(
              `[PhotoGallery] Failed to fetch thumbnail for photo ${photo.id}: ${response.status} ${response.statusText}`
            );
            fetchingPhotos.current.delete(photo.id);
            // Track the failure with incremented retry count
            setFailedThumbnails((prev) => ({
              ...prev,
              [photo.id]: (prev[photo.id] || 0) + 1,
            }));
            continue;
          }

          // Add small delay before next fetch to avoid rate limiting
          await delay(THUMBNAIL_FETCH_DELAY);

          const blob = await response.blob();
          const blobUrl = URL.createObjectURL(blob);

          debugLogger.log(
            `[PhotoGallery] Successfully loaded thumbnail for photo ${photo.id}, blob URL: ${blobUrl}`,
            { component: "PhotoGallery" }
          );

          setThumbnailCache((prev) => ({
            ...prev,
            [photo.id]: blobUrl,
          }));

          // Remove from failed thumbnails on success
          setFailedThumbnails((prev) => {
            const newFailed = { ...prev };
            delete newFailed[photo.id];
            return newFailed;
          });

          // Remove from fetching set after successful load
          fetchingPhotos.current.delete(photo.id);
        } catch (error) {
          console.error(
            `[PhotoGallery] Error loading thumbnail for photo ${photo.id}:`,
            error
          );
          fetchingPhotos.current.delete(photo.id);
          // Track the failure with incremented retry count
          setFailedThumbnails((prev) => ({
            ...prev,
            [photo.id]: (prev[photo.id] || 0) + 1,
          }));
        }
      }
    };

    if (photosProp.length > 0) {
      loadThumbnails();
    }
    // thumbnailCache/failedThumbnails are read through refs above rather than
    // listed here — see the ref declarations. retryTrigger re-runs the loader
    // for a manual retry of failed thumbnails.
  }, [photosProp, retryTrigger]);

  // Cleanup all blob URLs only when component unmounts
  useEffect(() => {
    const currentFetchingPhotos = fetchingPhotos.current;
    return () => {
      debugLogger.log("[PhotoGallery] Component unmounting, revoking blob URLs", {
        component: "PhotoGallery",
      });
      // Use the ref to access current cache (avoids stale closure)
      Object.values(thumbnailCacheRef.current).forEach((url) =>
        URL.revokeObjectURL(url)
      );
      currentFetchingPhotos.clear();
    };
  }, []); // Empty array - only run cleanup on unmount

  const handleToggleFavorite = async (photo: Photo) => {
    const next = !photo.isFavorite;
    if (!next && favoritesOnly && selectedPhoto?.id === photo.id) {
      // Remember where the open photo sat before the filter drops it
      setRetained({ photo: { ...photo, isFavorite: false }, index: photos.findIndex((p) => p.id === photo.id) });
    }
    setFavoriteOverride(photo.id, next);
    try {
      await photoService.updatePhoto(photo.id, { isFavorite: next });
      onFavoriteChanged?.(photo.id, next);
    } catch {
      // Roll back to whatever the parent last told us
      setFavoriteOverride(photo.id, undefined);
      setRetained((r) => (r?.photo.id === photo.id ? null : r));
      toast.error(
        next ? "Couldn't add to favorites. Try again." : "Couldn't remove from favorites. Try again."
      );
    }
  };

  const handleDelete = async (photoId: number) => {
    const confirmed = await confirm({
      title: "Delete photo",
      message:
        "This photo is removed from the trip, albums and map. You can't undo this.",
      confirmLabel: "Delete photo",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await photoService.deletePhoto(photoId);
      setSelectedPhoto(null);
      onPhotoDeleted?.();
    } catch {
      toast.error("Couldn't delete photo. Try again.");
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedPhoto) return;

    try {
      await photoService.updatePhoto(selectedPhoto.id, {
        caption: editCaption || null,
        takenAt: editTakenAt || null,
        // Only a changed place is sent; null clears it.
        ...(editLocationId !== (selectedPhoto.locationId ?? null) ? { locationId: editLocationId } : {}),
      });
      invalidatePlaces();
      setIsEditMode(false);
      onPhotoUpdated?.();
      toast.success("Photo updated");
    } catch {
      toast.error("Couldn't update photo. Try again.");
    }
  };

  const togglePhotoSelection = (photoId: number, shiftKey: boolean = false) => {
    const photoIndex = photos.findIndex((p) => p.id === photoId);

    // Handle shift-click range selection
    if (shiftKey && lastSelectedIndex !== null) {
      const newSelection = new Set(selectedPhotoIds);
      const start = Math.min(lastSelectedIndex, photoIndex);
      const end = Math.max(lastSelectedIndex, photoIndex);

      // Select all photos in the range
      for (let i = start; i <= end; i++) {
        newSelection.add(photos[i].id);
      }

      setSelectedPhotoIds(newSelection);
      setLastSelectedIndex(photoIndex);
    } else {
      // Normal toggle behavior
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

  const selectAllLoadedPhotos = () => {
    const allPhotoIds = new Set(photos.map((p) => p.id));
    setSelectedPhotoIds(allPhotoIds);
  };

  // Effect to select all photos after loading completes (handles the case where
  // photos state updates after the onLoadAllPhotos promise resolves)
  // Using a ref instead of state to avoid triggering re-renders during loading
  const pendingSelectAll = useRef(false);

  useEffect(() => {
    if (pendingSelectAll.current && photos.length > 0 && photos.length >= totalPhotosInView) {
      pendingSelectAll.current = false;
      const allPhotoIds = new Set(photos.map((p) => p.id));
      setSelectedPhotoIds(allPhotoIds);
    }
  }, [photos, totalPhotosInView]);

  // Load all photos and select them once complete
  const selectAllPhotosInFolderWithEffect = async () => {
    if (!onLoadAllPhotos) {
      selectAllLoadedPhotos();
      return;
    }

    try {
      pendingSelectAll.current = true;
      await onLoadAllPhotos();
      // The effect will handle selection once photos.length >= totalPhotosInView
    } catch {
      pendingSelectAll.current = false;
      toast.error("Couldn't load all photos. Try again.");
    }
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedPhotoIds(new Set());
    setLastSelectedIndex(null);
  };

  const deselectAllPhotos = () => {
    setSelectedPhotoIds(new Set());
    setLastSelectedIndex(null);
  };

  const handleAddToAlbum = async (albumId: number) => {
    if (selectedPhotoIds.size === 0) return;

    try {
      setIsAddingToAlbum(true);
      await photoService.addPhotosToAlbum(albumId, {
        photoIds: Array.from(selectedPhotoIds),
      });
      setShowAlbumSelectModal(false);
      setShowCreateAlbumForm(false);
      setSelectionMode(false);
      setSelectedPhotoIds(new Set());
      setLastSelectedIndex(null);
      onPhotosAddedToAlbum?.();
      toast.success(`Added ${selectedPhotoIds.size} photo(s) to album`);
    } catch {
      toast.error("Couldn't add photos to album. Try again.");
    } finally {
      setIsAddingToAlbum(false);
    }
  };

  const handleCreateAlbum = async () => {
    if (!newAlbumName.trim() || selectedPhotoIds.size === 0) return;

    // Get tripId from the first selected photo
    const firstPhotoId = Array.from(selectedPhotoIds)[0];
    const firstPhoto = photos.find((p) => p.id === firstPhotoId);
    if (!firstPhoto) return;

    try {
      setIsCreatingAlbum(true);
      // Create the album
      const newAlbum = await photoService.createAlbum({
        tripId: firstPhoto.tripId,
        name: newAlbumName,
        description: newAlbumDescription || undefined,
      });

      // Add selected photos to the new album
      await photoService.addPhotosToAlbum(newAlbum.id, {
        photoIds: Array.from(selectedPhotoIds),
      });

      // Reset form and close modals
      setNewAlbumName("");
      setNewAlbumDescription("");
      setShowCreateAlbumForm(false);
      setShowAlbumSelectModal(false);
      setSelectionMode(false);
      setSelectedPhotoIds(new Set());
      setLastSelectedIndex(null);
      onPhotosAddedToAlbum?.();
      toast.success(
        `Created album "${newAlbum.name}" with ${selectedPhotoIds.size} photo(s)`
      );
    } catch {
      toast.error("Couldn't create album. Try again.");
    } finally {
      setIsCreatingAlbum(false);
    }
  };

  const handleRemoveFromAlbum = async () => {
    if (selectedPhotoIds.size === 0 || !currentAlbumId) return;

    const confirmed = await confirm({
      title: "Remove from album",
      message: `${selectedPhotoIds.size} ${selectedPhotoIds.size === 1 ? "photo comes" : "photos come"} out of this album. ${selectedPhotoIds.size === 1 ? "It stays" : "They stay"} in your library.`,
      confirmLabel: `Remove ${selectedPhotoIds.size} ${selectedPhotoIds.size === 1 ? "photo" : "photos"}`,
      variant: "warning",
    });
    if (!confirmed) return;

    try {
      setIsAddingToAlbum(true);
      // Remove photos one by one (backend doesn't have bulk remove yet)
      const photoIds = Array.from(selectedPhotoIds);
      for (const photoId of photoIds) {
        await photoService.removePhotoFromAlbum(currentAlbumId, photoId);
      }
      setSelectionMode(false);
      setSelectedPhotoIds(new Set());
      setLastSelectedIndex(null);
      onPhotosRemovedFromAlbum?.();
      toast.success(`Removed ${photoIds.length} photo(s) from album`);
    } catch {
      toast.error("Couldn't remove photos from album. Try again.");
    } finally {
      setIsAddingToAlbum(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedPhotoIds.size === 0) return;

    const confirmed = await confirm({
      title: `Delete ${selectedPhotoIds.size} ${selectedPhotoIds.size === 1 ? "photo" : "photos"}`,
      message: `${selectedPhotoIds.size === 1 ? "This photo is" : "These photos are"} removed from the trip, albums and map. You can't undo this.`,
      confirmLabel: `Delete ${selectedPhotoIds.size} ${selectedPhotoIds.size === 1 ? "photo" : "photos"}`,
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      setIsDeletingPhotos(true);
      const photoIds = Array.from(selectedPhotoIds);
      for (const photoId of photoIds) {
        await photoService.deletePhoto(photoId);
      }
      setSelectionMode(false);
      setSelectedPhotoIds(new Set());
      setLastSelectedIndex(null);
      onPhotoDeleted?.();
    } catch {
      toast.error("Couldn't delete photos. Try again.");
    } finally {
      setIsDeletingPhotos(false);
    }
  };

  const getPhotoUrl = (photo: Photo): string | null => {
    if (photo.source === "local" && photo.localPath && photo.localPath !== "") {
      return getFullAssetUrl(photo.localPath);
    }
    // For Immich photos, use blob URL from cache
    if (photo.source === "immich") {
      return thumbnailCache[photo.id] || null;
    }
    return null;
  };

  const getThumbnailUrl = (photo: Photo): string | null => {
    if (
      photo.source === "local" &&
      photo.thumbnailPath &&
      photo.thumbnailPath !== ""
    ) {
      return getFullAssetUrl(photo.thumbnailPath);
    }
    // For Immich photos, use blob URL from cache
    if (photo.source === "immich") {
      return thumbnailCache[photo.id] || null;
    }
    // Fallback to full photo URL
    return getPhotoUrl(photo);
  };

  // Handle sort change - trigger reload from parent
  const handleSortChange = (newSortBy: string, newSortOrder: string) => {
    const field = normalizePhotoSortField(newSortBy);
    const order = normalizePhotoSortOrder(newSortOrder);
    setSortBy(field);
    setSortOrder(order);

    // Notify parent to reload photos with new sort. The parent forwards this
    // verbatim as the `sortBy` query param, so it must be the normalized value
    // — not the raw option string.
    if (onSortChange) {
      onSortChange(field, order);
    }
  };

  // Retry loading failed thumbnails (resets retry count for retryable photos)
  const handleRetryFailedThumbnails = () => {
    // Only reset counts for photos that haven't exceeded max retries
    // This allows one more attempt
    const retryablePhotos = Object.entries(failedThumbnails)
      .filter(([, count]) => count < MAX_THUMBNAIL_RETRIES)
      .map(([id]) => parseInt(id));

    if (retryablePhotos.length === 0) {
      toast.error("All failed thumbnails have reached maximum retry attempts");
      return;
    }

    debugLogger.log(`[PhotoGallery] Retrying ${retryablePhotos.length} failed thumbnails`, {
      component: "PhotoGallery",
    });
    setRetryTrigger((prev) => prev + 1);
    toast.success(`Retrying ${retryablePhotos.length} failed thumbnail(s)...`);
  };

  // Count of photos that can still be retried
  const retryableFailedCount = Object.values(failedThumbnails).filter(
    (count) => count < MAX_THUMBNAIL_RETRIES
  ).length;

  // Count of photos that have permanently failed (max retries exceeded)
  const permanentlyFailedCount = Object.values(failedThumbnails).filter(
    (count) => count >= MAX_THUMBNAIL_RETRIES
  ).length;

  // Photos are already sorted by the backend, no need to sort client-side
  const sortedPhotos = photos;

  const shouldVirtualize = sortedPhotos.length > VIRTUALIZATION_THRESHOLD;

  // Split photos into rows of VIRTUAL_GRID_COLUMNS for the virtualizer
  const photoRows = useMemo(() => {
    if (!shouldVirtualize) return [];
    const rows: Photo[][] = [];
    for (let i = 0; i < sortedPhotos.length; i += VIRTUAL_GRID_COLUMNS) {
      rows.push(sortedPhotos.slice(i, i + VIRTUAL_GRID_COLUMNS));
    }
    return rows;
  }, [sortedPhotos, shouldVirtualize]);

  // Scrollable container ref for the virtualizer
  const gridScrollContainerRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: photoRows.length,
    getScrollElement: () => gridScrollContainerRef.current,
    estimateSize: useCallback(() => VIRTUAL_ROW_HEIGHT, []),
    overscan: VIRTUAL_OVERSCAN,
  });

  if (allPhotos.length === 0 && !favoritesOnly) {
    return (
      <EmptyState
        icon={<EmptyIllustrations.NoPhotos />}
        message="No photos yet"
        subMessage="Upload photos or import them from Immich, then link them to places and days."
      />
    );
  }

  return (
    <div data-testid="photo-gallery" className={selectionMode ? 'pb-36 md:pb-24' : ''}>
      <ConfirmDialogComponent />

      <PhotoGalleryToolbar
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSortChange}
        favoritesOnly={favoritesOnly}
        favoriteCount={favoriteCount}
        isFavoritesControlled={isFavoritesControlled}
        favoritesTotal={favoritesTotal}
        onToggleFavoritesOnly={() =>
          isFavoritesControlled
            ? onFavoritesOnlyChange?.(!favoritesOnly)
            : setInternalFavoritesOnly((v) => !v)
        }
        displayedPhotoCount={
          isFavoritesControlled && favoritesOnly && favoritesTotal !== undefined
            ? favoriteCount
            : photos.length
        }
        retryableFailedCount={retryableFailedCount}
        permanentlyFailedCount={permanentlyFailedCount}
        onRetryFailedThumbnails={handleRetryFailedThumbnails}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
        totalPhotosInView={totalPhotosInView}
        loadedPhotoCount={photos.length}
        canLoadAllPhotos={Boolean(onLoadAllPhotos)}
        onLoadAllPhotos={selectAllPhotosInFolderWithEffect}
      />

      {favoritesOnly && photos.length === 0 && (
        <p className="py-10 text-center text-sm text-slate dark:text-dusk-400">
          No favorites among these photos yet. Tap the star on a photo to add it.
        </p>
      )}

      {/* Grid View — 3-up on phones: at 2 columns a 200-photo trip was ~50
          rows of scrolling, and it disagreed with the virtualized path below,
          which has always rendered 4 columns at every width. */}
      {viewMode === "grid" && !shouldVirtualize && (
        <div className="grid grid-cols-3 md:grid-cols-3 lg:grid-cols-4 gap-1.5 sm:gap-3">
          {sortedPhotos.map((photo, index) => (
            <PhotoGridItem
              key={photo.id}
              photo={photo}
              index={index}
              thumbnailUrl={getThumbnailUrl(photo)}
              isSelected={selectedPhotoIds.has(photo.id)}
              selectionMode={selectionMode}
              coverPhotoId={coverPhotoId}
              onToggleSelection={togglePhotoSelection}
              onSelectPhoto={setSelectedPhoto}
              onToggleFavorite={handleToggleFavorite}
              canEdit={canEdit}
            />
          ))}
        </div>
      )}

      {/* Virtualized Grid View (for large galleries) */}
      {viewMode === "grid" && shouldVirtualize && (
        <div
          ref={gridScrollContainerRef}
          className="overflow-auto"
          style={{ height: "calc(100vh - 280px)" }}
        >
          <div
            className="relative w-full"
            style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const rowPhotos = photoRows[virtualRow.index];
              return (
                <div
                  key={virtualRow.key}
                  className="absolute top-0 left-0 w-full grid grid-cols-4 gap-1.5 sm:gap-3"
                  style={{
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  {rowPhotos.map((photo, columnIndex) => {
                    // Rows are fixed-size chunks of sortedPhotos, so the
                    // position in the full list is arithmetic. Deriving it
                    // beats looking it up in a map: a lookup can miss, and the
                    // only thing to do on a miss is guess an index, which
                    // silently mislabels the photo for screen readers and
                    // skews the lazy-loading threshold.
                    const globalIndex =
                      virtualRow.index * VIRTUAL_GRID_COLUMNS + columnIndex;
                    return (
                      <PhotoGridItem
                        key={photo.id}
                        photo={photo}
                        index={globalIndex}
                        thumbnailUrl={getThumbnailUrl(photo)}
                        isSelected={selectedPhotoIds.has(photo.id)}
                        selectionMode={selectionMode}
                        coverPhotoId={coverPhotoId}
                        onToggleSelection={togglePhotoSelection}
                        onSelectPhoto={setSelectedPhoto}
                        onToggleFavorite={handleToggleFavorite}
                        canEdit={canEdit}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* List View */}
      {viewMode === "list" && (
        <div className="space-y-2">
          {sortedPhotos.map((photo, index) => (
            <PhotoListItem
              key={photo.id}
              photo={photo}
              index={index}
              thumbnailUrl={getThumbnailUrl(photo)}
              isSelected={selectedPhotoIds.has(photo.id)}
              selectionMode={selectionMode}
              coverPhotoId={coverPhotoId}
              onToggleSelection={togglePhotoSelection}
              onSelectPhoto={setSelectedPhoto}
              onToggleFavorite={handleToggleFavorite}
              canEdit={canEdit}
            />
          ))}
        </div>
      )}

      {/* Photo Lightbox */}
      {selectedPhoto && (
        <PhotoLightbox
          photo={withFavorite(selectedPhoto)}
          photos={lightboxPhotos}
          onToggleFavorite={
            canEdit
              ? () => handleToggleFavorite(withFavorite(selectedPhoto))
              : undefined
          }
          getPhotoUrl={getPhotoUrl}
          onClose={() => {
            setSelectedPhoto(null);
            setRetained(null);
            setIsEditMode(false);
          }}
          onNavigate={(photo) => {
            setRetained(null);
            setSelectedPhoto(photo);
          }}
          onEdit={() => {
            setEditCaption(selectedPhoto.caption || "");
            // Format takenAt for datetime-local input (YYYY-MM-DDTHH:mm)
            if (selectedPhoto.takenAt) {
              const date = new Date(selectedPhoto.takenAt);
              const formatted = date.toISOString().slice(0, 16);
              setEditTakenAt(formatted);
            } else {
              setEditTakenAt(null);
            }
            setEditLocationId(selectedPhoto.locationId ?? null);
            setIsEditMode(true);
          }}
          onDelete={() => handleDelete(selectedPhoto.id)}
          onSetCover={
            onSetCoverPhoto
              ? () => {
                  onSetCoverPhoto(selectedPhoto.id);
                  setSelectedPhoto(null);
                }
              : undefined
          }
          showCoverButton={
            !!onSetCoverPhoto && coverPhotoId !== selectedPhoto.id
          }
          editMode={isEditMode}
          editCaption={editCaption}
          onEditCaptionChange={setEditCaption}
          editTakenAt={editTakenAt}
          onEditTakenAtChange={setEditTakenAt}
          editLocationId={editLocationId}
          onEditLocationChange={setEditLocationId}
          onSaveEdit={handleSaveEdit}
          onCancelEdit={() => setIsEditMode(false)}
          tripId={tripId}
          onPhotoLinksUpdated={onPhotoUpdated}
        />
      )}

      {/* Album selection modal */}
      {albums && (
        <AlbumSelectModal
          isOpen={showAlbumSelectModal}
          albums={albums}
          selectedCount={selectedPhotoIds.size}
          showCreateAlbumForm={showCreateAlbumForm}
          newAlbumName={newAlbumName}
          newAlbumDescription={newAlbumDescription}
          isAddingToAlbum={isAddingToAlbum}
          isCreatingAlbum={isCreatingAlbum}
          onClose={closeAlbumSelectModal}
          onShowCreateForm={setShowCreateAlbumForm}
          onNewAlbumNameChange={setNewAlbumName}
          onNewAlbumDescriptionChange={setNewAlbumDescription}
          onAddToAlbum={handleAddToAlbum}
          onCreateAlbum={handleCreateAlbum}
        />
      )}

      {/* Entity Picker Modal for Bulk Linking */}
      {showEntityPickerModal && photos.length > 0 && selectedPhotoIds.size > 0 && (
        <EntityPickerModal
          tripId={photos[0].tripId}
          photoIds={Array.from(selectedPhotoIds)}
          onClose={() => setShowEntityPickerModal(false)}
          onSuccess={() => {
            setSelectionMode(false);
            setSelectedPhotoIds(new Set());
          }}
        />
      )}

      {/* Batch place: set (or clear) the place of the selected photos */}
      {showBatchPlaceModal && photosProp.length > 0 && selectedPhotoIds.size > 0 && (
        <BatchPlaceModal
          tripId={tripId ?? photosProp[0].tripId}
          photoIds={Array.from(selectedPhotoIds)}
          onClose={() => setShowBatchPlaceModal(false)}
          onSuccess={() => {
            setSelectionMode(false);
            setSelectedPhotoIds(new Set());
            onPhotoUpdated?.();
          }}
        />
      )}

      {/* Floating Batch Operations Toolbar */}
      {selectionMode && (
        <BatchPhotoToolbar
          selectedCount={selectedPhotoIds.size}
          totalCount={photos.length}
          onSelectAll={selectAllLoadedPhotos}
          onDeselectAll={deselectAllPhotos}
          onExitSelectionMode={exitSelectionMode}
          onAddToAlbum={() => setShowAlbumSelectModal(true)}
          onLinkToEntity={() => setShowEntityPickerModal(true)}
          onSetPlace={() => setShowBatchPlaceModal(true)}
          onDelete={handleDeleteSelected}
          onRemoveFromAlbum={currentAlbumId ? handleRemoveFromAlbum : undefined}
          isDeleting={isDeletingPhotos}
          isInAlbum={!!currentAlbumId && currentAlbumId > 0}
          hasAlbums={!!albums && albums.length > 0}
        />
      )}
    </div>
  );
}
