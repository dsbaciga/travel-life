import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Photo, PhotoAlbum } from "../types/photo";
import { stripMarkdown } from "../utils/stripMarkdown";
import photoService from "../services/photo.service";
import toast from "react-hot-toast";
import { getFullAssetUrl } from "../lib/config";
import { getAccessToken } from "../lib/axios";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import PhotoLightbox from "./PhotoLightbox";
import ProgressiveImage from "./ProgressiveImage";
import FavoriteStarButton from "./FavoriteStarButton";
import EntityPickerModal from "./EntityPickerModal";
import BatchPhotoToolbar from "./BatchPhotoToolbar";
import BatchPlaceModal from "./BatchPlaceModal";
import { useInvalidatePlaces } from "../hooks/usePlaces";
import EmptyState, { EmptyIllustrations } from "./EmptyState";
import { formatDuration } from "../utils/duration";
import Icon from "./ui/Icon";
import SegmentedControl from "./ui/SegmentedControl";
import Modal from "./Modal";

/** Number of photos beyond which we enable virtual scrolling for the grid */
const VIRTUALIZATION_THRESHOLD = 50;
/** Fixed column count used for virtualization row calculation */
const VIRTUAL_GRID_COLUMNS = 4;
/** Estimated row height in pixels (square aspect ratio items + gap) */
const VIRTUAL_ROW_HEIGHT = 260;
/** Number of rows to render outside the visible area */
const VIRTUAL_OVERSCAN = 3;

/**
 * Sort fields the photos API accepts, mirroring the backend `PhotoSortBy`
 * enum. The value is forwarded verbatim as `sortBy`, and the query schema
 * rejects anything outside this set with a 400.
 */
type PhotoSortField = "date" | "caption" | "created";

/** Sort directions the photos API accepts. */
type PhotoSortOrder = "asc" | "desc";

function isPhotoSortField(value: string): value is PhotoSortField {
  return value === "date" || value === "caption" || value === "created";
}

/**
 * Coerce a sort field to one the API accepts.
 *
 * Callers persist the previous selection (page state, saved filters), so the
 * retired `name` and `location` values can still arrive from an older session.
 * Mapping them here keeps a stale preference from wedging the gallery on a 400.
 */
function normalizePhotoSortField(value: string | undefined): PhotoSortField {
  if (value && isPhotoSortField(value)) {
    return value;
  }
  // `name` was the old label for caption ordering; `location` no longer exists
  // server-side and used to fall through to date ordering anyway.
  return value === "name" ? "caption" : "date";
}

/** Anything that is not an explicit "asc" sorts descending, the API default. */
function normalizePhotoSortOrder(value: string | undefined): PhotoSortOrder {
  return value === "asc" ? "asc" : "desc";
}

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
  onSortChange?: (sortBy: string, sortOrder: string) => void;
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

// Helper function for delays
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Maximum number of retry attempts for failed thumbnails (to avoid infinite loops)
const MAX_THUMBNAIL_RETRIES = 2;

/**
 * Fetches a URL with exponential backoff retry logic for handling rate limiting.
 * Specifically designed to handle Immich API 429 responses gracefully.
 * @param url - The URL to fetch
 * @param options - Standard fetch options (headers, etc.)
 * @param maxRetries - Maximum number of retry attempts (default: 4)
 * @param initialDelay - Initial delay in ms before first retry (default: 1000, doubles each retry)
 * @returns The fetch Response object
 * @throws Error if all retries fail
 */
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 4,
  initialDelay = 1000
): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);

      // If rate limited, wait and retry
      if (response.status === 429 && attempt < maxRetries) {
        const retryDelay = initialDelay * Math.pow(2, attempt);
        console.log(`[PhotoGallery] Rate limited (429). Retrying in ${retryDelay}ms (attempt ${attempt + 1}/${maxRetries})`);
        await delay(retryDelay);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < maxRetries) {
        const retryDelay = initialDelay * Math.pow(2, attempt);
        console.log(`[PhotoGallery] Fetch error. Retrying in ${retryDelay}ms (attempt ${attempt + 1}/${maxRetries})`);
        await delay(retryDelay);
      }
    }
  }

  throw lastError || new Error('Fetch failed after retries');
}

/**
 * Individual photo grid item extracted as a separate component to be shared
 * between the simple grid and the virtualized grid renderers.
 */
function PhotoGridItem({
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
}: {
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
}) {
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
          alt={photo.caption || "Photo"}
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
              ? ""
              : "opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"
          }`}
        />
      )}

      {/* Selection checkbox */}
      {selectionMode && (
        <div className="absolute top-2 left-2 z-10">
          <div
            className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
              isSelected
                ? "border-primary-600 bg-primary-600 dark:border-gold dark:bg-gold"
                : "border-gray-300 bg-white/90 backdrop-blur-sm dark:border-dusk-500 dark:bg-navy-800/90"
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
        console.log(
          "[PhotoGallery] Revoking blob URLs for removed photos:",
          removedPhotoIds
        );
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
        console.log("[PhotoGallery] No access token available");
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

          console.log(
            `[PhotoGallery] Fetching thumbnail for photo ${photo.id} (attempt ${currentRetryCount + 1}/${MAX_THUMBNAIL_RETRIES}):`,
            fullUrl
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

          console.log(
            `[PhotoGallery] Successfully loaded thumbnail for photo ${photo.id}, blob URL: ${blobUrl}`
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
      console.log("[PhotoGallery] Component unmounting, revoking blob URLs");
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

    console.log(`[PhotoGallery] Retrying ${retryablePhotos.length} failed thumbnails`);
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

      {/* Controls: layout, sort and filter on the left; count, retry and select on the right */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            size="sm"
            ariaLabel="Gallery layout"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: "grid", label: "Grid view", icon: "grid", title: "Grid view", iconOnly: true },
              { value: "list", label: "List view", icon: "list", title: "List view", iconOnly: true },
            ]}
          />

          <select
            value={`${sortBy}-${sortOrder}`}
            onChange={(e) => {
              const [newSortBy, newSortOrder] = e.target.value.split("-");
              handleSortChange(newSortBy, newSortOrder);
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
            onClick={() =>
              isFavoritesControlled
                ? onFavoritesOnlyChange?.(!favoritesOnly)
                : setInternalFavoritesOnly((v) => !v)
            }
            aria-pressed={favoritesOnly}
            title={
              favoriteCount === 0
                ? "No favorites yet. Star a photo to add it here."
                : "Show only favorite photos"
            }
            className={`chip ${favoritesOnly ? "chip-active" : ""}`}
          >
            <Icon name={favoritesOnly ? "starFilled" : "star"} size={14} />
            <span className="tabular-nums">
              Favorites
              {favoriteCount > 0 && (!isFavoritesControlled || (favoritesOnly && favoritesTotal !== undefined))
                ? ` (${favoriteCount})`
                : ""}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs tabular-nums text-slate dark:text-dusk-400">
            {(() => {
              // Controlled filter: show the full favorites count, not the page size
              const count =
                isFavoritesControlled && favoritesOnly && favoritesTotal !== undefined
                  ? favoriteCount
                  : photos.length;
              return `${count} photo${count !== 1 ? "s" : ""}`;
            })()}
          </span>

          {retryableFailedCount > 0 && (
            <button
              type="button"
              onClick={handleRetryFailedThumbnails}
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
            onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
            aria-pressed={selectionMode}
            className={`btn-ghost-sm ${
              selectionMode
                ? "!border-primary-500/50 !bg-primary-50 !text-primary-700 dark:!border-gold/40 dark:!bg-gold/15 dark:!text-gold"
                : ""
            }`}
          >
            <Icon name={selectionMode ? "close" : "success"} size={16} />
            {selectionMode ? "Done" : "Select"}
          </button>
        </div>
      </div>

      {selectionMode && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="text-sm text-slate dark:text-dusk-400">
            <span className="[@media(pointer:coarse)]:hidden">Click photos to select. Hold Shift for range selection.</span>
            <span className="hidden [@media(pointer:coarse)]:inline">Tap photos to select.</span>
          </span>
          {totalPhotosInView > photos.length && onLoadAllPhotos && (
            <button type="button" onClick={selectAllPhotosInFolderWithEffect} className="btn-link-sm">
              Load all <span className="tabular-nums">{totalPhotosInView}</span> photos
            </button>
          )}
        </div>
      )}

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
          {sortedPhotos.map((photo, index) => {
            const thumbnailUrl = getThumbnailUrl(photo);
            const isSelected = selectedPhotoIds.has(photo.id);
            return (
              <div
                key={photo.id}
                role="button"
                tabIndex={0}
                aria-label={photo.caption || `Photo ${index + 1}`}
                {...(selectionMode && { 'aria-pressed': isSelected })}
                className={`focus-ring relative group cursor-pointer rounded-xl border bg-white p-3 transition-colors dark:bg-navy-800 ${
                  isSelected
                    ? "border-transparent ring-2 ring-primary-500 dark:ring-gold"
                    : "border-gray-200 hover:border-primary-300 dark:border-dusk-700 dark:hover:border-dusk-500"
                }`}
                onClick={(e) =>
                  selectionMode
                    ? togglePhotoSelection(photo.id, e.shiftKey)
                    : setSelectedPhoto(photo)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (selectionMode) {
                      togglePhotoSelection(photo.id, e.shiftKey);
                    } else {
                      setSelectedPhoto(photo);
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
                            ? "border-primary-600 bg-primary-600 dark:border-gold dark:bg-gold"
                            : "border-gray-300 bg-white dark:border-dusk-500 dark:bg-navy-800"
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
                        alt={photo.caption || "Photo"}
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
                            onToggle={() => handleToggleFavorite(photo)}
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
                          {photo.source === "local" ? "Uploaded" : "Immich"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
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
        <Modal
          isOpen={showAlbumSelectModal}
          onClose={() => {
            if (!isAddingToAlbum && !isCreatingAlbum) closeAlbumSelectModal();
          }}
          closeOnBackdropClick={!isAddingToAlbum && !isCreatingAlbum}
          closeOnEscape={!isAddingToAlbum && !isCreatingAlbum}
          title={showCreateAlbumForm ? "Create new album" : "Select album"}
          icon="album"
          maxWidth="md"
          footer={
            showCreateAlbumForm ? (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateAlbumForm(false);
                    setNewAlbumName("");
                    setNewAlbumDescription("");
                  }}
                  className="btn btn-secondary btn-sm"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleCreateAlbum}
                  disabled={!newAlbumName.trim() || isCreatingAlbum || isAddingToAlbum}
                  className="btn btn-primary btn-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isCreatingAlbum ? "Creating…" : "Create album"}
                </button>
              </div>
            ) : (
              <div className="flex justify-end">
                <button type="button" onClick={closeAlbumSelectModal} className="btn-ghost-sm">
                  Cancel
                </button>
              </div>
            )
          }
        >
          {!showCreateAlbumForm ? (
            <>
              <p className="mb-4 text-sm text-slate dark:text-dusk-400">
                Add <span className="tabular-nums">{selectedPhotoIds.size}</span> selected photo
                {selectedPhotoIds.size !== 1 ? "s" : ""} to:
              </p>

              <button
                type="button"
                onClick={() => setShowCreateAlbumForm(true)}
                className="focus-ring mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-cream p-3 text-sm font-semibold text-primary-700 transition-colors hover:border-primary-300 dark:border-dusk-600 dark:bg-navy-900 dark:text-teal-300 dark:hover:border-dusk-500"
              >
                <Icon name="add" size={16} />
                Create new album
              </button>

              <div className="max-h-96 space-y-2 overflow-y-auto">
                {albums.map((album) => (
                  <button
                    type="button"
                    key={album.id}
                    onClick={() => handleAddToAlbum(album.id)}
                    disabled={isAddingToAlbum}
                    className="focus-ring w-full rounded-xl border border-gray-200 p-3 text-left transition-colors hover:border-primary-300 disabled:cursor-not-allowed disabled:opacity-50 dark:border-dusk-700 dark:hover:border-dusk-500"
                  >
                    <div className="text-sm font-semibold text-charcoal dark:text-white">
                      {album.name}
                    </div>
                    {album.description && (
                      <div className="mt-1 line-clamp-2 text-xs text-slate dark:text-dusk-400">
                        {stripMarkdown(album.description)}
                      </div>
                    )}
                    <div className="mt-1 text-xs tabular-nums text-slate dark:text-dusk-400">
                      {album._count?.photoAssignments || 0} photos
                    </div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mb-4 text-sm text-slate dark:text-dusk-400">
                Create a new album with <span className="tabular-nums">{selectedPhotoIds.size}</span> selected
                photo{selectedPhotoIds.size !== 1 ? "s" : ""}.
              </p>
              <div className="space-y-4">
                <div>
                  <label htmlFor="new-album-name" className="label">
                    Album name
                  </label>
                  <input
                    id="new-album-name"
                    type="text"
                    value={newAlbumName}
                    onChange={(e) => setNewAlbumName(e.target.value)}
                    placeholder="Name this album"
                    className="input"
                    autoFocus
                  />
                </div>
                <div>
                  <label htmlFor="new-album-description" className="label">
                    Description (optional)
                  </label>
                  <textarea
                    id="new-album-description"
                    value={newAlbumDescription}
                    onChange={(e) => setNewAlbumDescription(e.target.value)}
                    placeholder="What belongs in this album?"
                    rows={3}
                    className="input"
                  />
                </div>
              </div>
            </>
          )}
        </Modal>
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
