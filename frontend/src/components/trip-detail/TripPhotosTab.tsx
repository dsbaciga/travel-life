import Icon from '../ui/Icon';
import { useState, useEffect, useMemo, lazy, Suspense } from "react";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import type { Trip } from "../../types/trip";
import type { Photo, PhotoAlbum } from "../../types/photo";
import type { ConfirmDialogProps } from "../ConfirmDialog";
import type { usePagedPagination } from "../../hooks/usePagedPagination";
import photoService, { type PhotoSortField, type PhotoSortOrder } from "../../services/photo.service";
import tripService from "../../services/trip.service";
import AlbumsSidebar from "../AlbumsSidebar";
import AlbumModal from "../AlbumModal";
import AddPhotosToAlbumModal from "../AddPhotosToAlbumModal";
import Pagination from "../Pagination";
import TripHighlights from "./TripHighlights";
import SegmentedControl, { type SegmentedOption } from "../ui/SegmentedControl";
import { segmentedPanelId, segmentedTabId } from "../ui/segmentedIds";
import EmptyState from "../EmptyState";
import ErrorBoundary from "../ErrorBoundary";
import LoadingSpinner from "../LoadingSpinner";
import DragDropUpload from "../DragDropUpload";
import { useDragDropOverlay } from "../../hooks/useDragDropOverlay";
import { useImmichThumbnailCache } from "../../hooks/useImmichThumbnail";
import { getFullAssetUrl } from "../../lib/config";
import { useTripEditAccess } from "../../hooks/useTripEditAccess";
import { useCreateFromUrlParam } from "../../hooks/useCreateFromUrlParam";
import {
  useFavoritePhotos,
  favoritePhotosKey,
  highlightsKey,
  type FavoritesScope,
} from "../../hooks/useFavoritePhotos";

const PhotoGallery = lazy(() => import("../PhotoGallery"));
const PhotoUploadModal = lazy(() =>
  import("../PhotoUpload").then((m) => ({ default: m.PhotoUploadModal }))
);
const PhotoTimeline = lazy(() => import("../PhotoTimeline"));
const PhotosMapView = lazy(() => import("../PhotosMapView"));
const PhotoLightbox = lazy(() => import("../PhotoLightbox"));
const AlbumSuggestions = lazy(() => import("../AlbumSuggestions"));
const PhotoActivityAutoLinkModal = lazy(
  () => import("../PhotoActivityAutoLinkModal")
);

type ConfirmOptions = Omit<
  ConfirmDialogProps,
  "isOpen" | "onClose" | "onConfirm" | "isLoading"
>;
type PagedPaginationResult = ReturnType<typeof usePagedPagination<Photo>>;

type PhotosView = "gallery" | "timeline" | "map" | "highlights";

const VIEW_ID_BASE = "trip-photos-view";
const VIEW_OPTIONS: Array<SegmentedOption<PhotosView>> = [
  { value: "gallery", label: "Gallery" },
  { value: "timeline", label: "By day" },
  { value: "map", label: "Map" },
  { value: "highlights", label: "Highlights" },
];

interface TripPhotosTabProps {
  trip: Trip;
  albums: PhotoAlbum[];
  areAlbumsLoading: boolean;
  totalPhotosCount: number;
  unsortedPhotosCount: number;
  selectedAlbumId: number | null;
  onSelectAlbum: (albumId: number | null) => void;
  filteredPhotos: Photo[];
  photosPagination: PagedPaginationResult;
  unsortedPagination: PagedPaginationResult;
  albumPhotosPagination: PagedPaginationResult;
  onPhotoSortChange: (sortBy: PhotoSortField, sortOrder: PhotoSortOrder) => void;
  initialSortBy: PhotoSortField;
  initialSortOrder: PhotoSortOrder;
  existingImmichAssetIds: Set<string>;
  existingGooglePhotosIds?: Set<string>;
  onRefreshImmichAssetIds: () => Promise<void>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** A photo to open in the lightbox on arrival (the `?photo=` deep link). */
  openPhotoId?: number | null;
  onOpenPhotoHandled?: () => void;
}

export default function TripPhotosTab({
  trip,
  albums,
  areAlbumsLoading,
  totalPhotosCount,
  unsortedPhotosCount,
  selectedAlbumId,
  onSelectAlbum,
  filteredPhotos,
  photosPagination,
  unsortedPagination,
  albumPhotosPagination,
  onPhotoSortChange,
  initialSortBy,
  initialSortOrder,
  existingImmichAssetIds,
  existingGooglePhotosIds,
  onRefreshImmichAssetIds,
  confirm,
  openPhotoId = null,
  onOpenPhotoHandled,
}: TripPhotosTabProps) {
  const queryClient = useQueryClient();
  const tripId = trip.id;

  const [showAlbumModal, setShowAlbumModal] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<PhotoAlbum | null>(null);
  const [showAlbumsMobileDrawer, setShowAlbumsMobileDrawer] = useState(false);
  const [showAddPhotosModal, setShowAddPhotosModal] = useState(false);
  // Stable between renders: the add-photos dialog reloads whenever this changes identity.
  const albumPhotoIds = useMemo(() => new Set(filteredPhotos.map((p) => p.id)), [filteredPhotos]);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [view, setView] = useState<PhotosView>("gallery");
  // A ?photo= deep link needs the gallery, which is what opens the lightbox.
  const [seenOpenPhotoId, setSeenOpenPhotoId] = useState(openPhotoId);
  if (openPhotoId !== seenOpenPhotoId) {
    setSeenOpenPhotoId(openPhotoId);
    if (openPhotoId != null) setView("gallery");
  }
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [mapPhoto, setMapPhoto] = useState<Photo | null>(null);
  const { loadThumbnails, getThumbnailUrl } = useImmichThumbnailCache();
  const [showAutoLinkModal, setShowAutoLinkModal] = useState(false);
  const { canEdit, isLoading: isAccessLoading } = useTripEditAccess(trip.id);
  // `?action=upload` (the mobile capture sheet's "Photos") opens the Add photos dialog. It waits for
  // the viewer's access, and a viewer who cannot add photos just has the param cleared.
  useCreateFromUrlParam(
    () => {
      if (canEdit) setShowUploadModal(true);
    },
    { action: "upload", enabled: !isAccessLoading }
  );

  // Page-wide drop: files dropped anywhere on the tab are staged in the upload dialog.
  const { isDraggingFiles, setupListeners } = useDragDropOverlay();
  useEffect(() => {
    if (!canEdit) return;
    return setupListeners();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit]); // setupListeners only touches state and refs
  const handleFilesDropped = (files: File[]) => {
    setPendingFiles(files);
    setShowUploadModal(true);
  };

  useEffect(() => {
    if (mapPhoto?.source === "immich") void loadThumbnails([mapPhoto]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapPhoto?.id]);
  const getMapPhotoUrl = (photo: Photo): string | null => {
    if (photo.source === "immich") return getThumbnailUrl(photo.id) ?? null;
    return photo.localPath ? getFullAssetUrl(photo.localPath) : null;
  };

  // Favorites filter: server-side, scoped like the gallery (trip, unsorted or
  // one album) and sorted like it, with its own query key and paging.
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favSort, setFavSort] = useState({
    by: initialSortBy,
    order: initialSortOrder,
  });
  // Optimistic star state, kept here so it survives the gallery remounting
  // (Highlights view) and covers the unfiltered list, which is not a query.
  const [favoriteOverrides, setFavoriteOverrides] = useState<
    Record<number, boolean>
  >({});
  const handleFavoriteOverride = (photoId: number, value: boolean | undefined) =>
    setFavoriteOverrides((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[photoId];
      else next[photoId] = value;
      return next;
    });
  const favoritesScope: FavoritesScope =
    selectedAlbumId === null
      ? "all"
      : selectedAlbumId === -1
      ? "unsorted"
      : { albumId: selectedAlbumId };
  const favorites = useFavoritePhotos({
    tripId,
    scope: favoritesScope,
    sortBy: favSort.by,
    sortOrder: favSort.order,
    enabled: favoritesOnly && view === "gallery",
  });
  const { resetPage: resetFavoritesPage } = favorites;
  useEffect(() => {
    resetFavoritesPage();
  }, [selectedAlbumId, resetFavoritesPage]);

  const currentAlbum =
    selectedAlbumId !== null && selectedAlbumId > 0
      ? albums.find((a) => a.id === selectedAlbumId)
      : undefined;

  const refreshCurrentPhotoView = () => {
    // The trip's story page keeps its own copy of every photo.
    queryClient.invalidateQueries({ queryKey: ["story-photos", tripId] });
    if (selectedAlbumId === null) {
      photosPagination.loadInitial();
    } else if (selectedAlbumId === -1) {
      unsortedPagination.loadInitial();
    } else {
      albumPhotosPagination.loadInitial();
    }
  };

  const handleCreateAlbum = () => {
    setEditingAlbum(null);
    setShowAlbumModal(true);
  };

  const handleEditAlbum = (album: PhotoAlbum) => {
    setEditingAlbum(album);
    setShowAlbumModal(true);
  };

  const handleSaveAlbum = async (data: { name: string; description: string }) => {
    try {
      if (editingAlbum) {
        await photoService.updateAlbum(editingAlbum.id, data);
        toast.success("Album updated");
      } else {
        await photoService.createAlbum({
          tripId,
          ...data,
        });
        toast.success("Album created");
      }

      queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
      setShowAlbumModal(false);
      setEditingAlbum(null);
    } catch (err) {
      toast.error(
        editingAlbum ? "Couldn't update album. Try again." : "Couldn't create album. Try again."
      );
      throw err;
    }
  };

  const handleDeleteAlbum = async (albumId: number) => {
    const confirmed = await confirm({
      title: "Delete album",
      message: "The album is deleted. The photos stay in your library.",
      confirmLabel: "Delete album",
      variant: "danger",
    });
    if (!confirmed) {
      return;
    }

    try {
      await photoService.deleteAlbum(albumId);
      toast.success("Album deleted");

      if (selectedAlbumId === albumId) {
        onSelectAlbum(null);
      }

      queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
    } catch {
      toast.error("Couldn't delete album. Try again.");
    }
  };

  const activePagination =
    selectedAlbumId === null
      ? photosPagination
      : selectedAlbumId === -1
      ? unsortedPagination
      : albumPhotosPagination;

  const viewPanelProps = (value: PhotosView) => ({
    id: segmentedPanelId(VIEW_ID_BASE, value),
    role: "tabpanel" as const,
    "aria-labelledby": segmentedTabId(VIEW_ID_BASE, value),
  });

  const viewFallback = (message: string) => (
    <LoadingSpinner.FullPage message={message} />
  );

  const albumTitle =
    selectedAlbumId === null
      ? "All photos"
      : selectedAlbumId === -1
      ? "Unsorted"
      : currentAlbum?.name ?? "Album";
  const albumCount =
    selectedAlbumId === null
      ? totalPhotosCount
      : selectedAlbumId === -1
      ? unsortedPhotosCount
      : currentAlbum?._count?.photoAssignments ?? 0;

  const handleRemoveCoverPhoto = async () => {
    const confirmed = await confirm({
      title: "Remove cover photo",
      message: "The cover photo comes off this trip. The photo stays in your library.",
      confirmLabel: "Remove cover photo",
      variant: "warning",
    });
    if (!confirmed) return;

    try {
      await tripService.updateCoverPhoto(trip.id, null);
      toast.success("Cover photo removed");
      queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
      queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch {
      toast.error("Couldn't remove cover photo. Try again.");
    }
  };

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Workspace toolbar: the view switcher and the page's actions */}
      <div className="panel-tight flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          variant="tabs"
          idBase={VIEW_ID_BASE}
          ariaLabel="Photo view"
          options={VIEW_OPTIONS}
          value={view}
          onChange={setView}
        />
        <div className="flex flex-wrap items-center gap-2">
          {view === "gallery" && (
            <button
              type="button"
              onClick={() => setShowAlbumsMobileDrawer(true)}
              className="btn-ghost-sm lg:hidden"
            >
              <Icon name="album" size={16} />
              Albums
            </button>
          )}
          {canEdit && totalPhotosCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAutoLinkModal(true)}
              title="Suggests an activity for each photo from the time it was taken. You review before anything is linked."
              className="btn-ghost-sm"
            >
              <Icon name="link" size={16} />
              Auto-link to activities
            </button>
          )}
          {canEdit && trip.coverPhoto && (
            <button
              type="button"
              onClick={handleRemoveCoverPhoto}
              className="btn-link-danger-sm"
            >
              Remove cover photo
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="btn btn-primary btn-sm"
            >
              <Icon name="add" size={16} />
              Add photos
            </button>
          )}
        </div>
      </div>

      {/* Smart album suggestions: show in "All photos" and "Unsorted" */}
      {view === "gallery" &&
        (selectedAlbumId === null || selectedAlbumId === -1) &&
        unsortedPhotosCount >= 3 && (
          <Suspense fallback={null}>
            <AlbumSuggestions
              tripId={trip.id}
              onAlbumCreated={() => {
                queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
                if (selectedAlbumId === null) {
                  photosPagination.loadInitial();
                } else {
                  unsortedPagination.loadInitial();
                }
              }}
            />
          </Suspense>
        )}

      {view === "gallery" && (
        <div
          {...viewPanelProps("gallery")}
          className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
        >
          {/* Left: albums. Hidden below lg, where the Albums button opens the same list in a dialog. */}
          <div
            data-testid="albums-column"
            className="panel hidden lg:sticky lg:top-[calc(6rem+var(--trip-floating-header-h,0px))] lg:col-span-3 lg:block"
          >
            <AlbumsSidebar
              albums={albums}
              isLoading={areAlbumsLoading}
              selectedAlbumId={selectedAlbumId}
              totalPhotos={totalPhotosCount}
              unsortedPhotosCount={unsortedPhotosCount}
              onSelectAlbum={onSelectAlbum}
              onCreateAlbum={handleCreateAlbum}
              onEditAlbum={handleEditAlbum}
              onDeleteAlbum={handleDeleteAlbum}
              canEdit={canEdit}
              isMobileDrawerOpen={showAlbumsMobileDrawer}
              onCloseMobileDrawer={() => setShowAlbumsMobileDrawer(false)}
            />
          </div>

          {/* Right: the photos */}
          <div className="panel min-w-0 lg:col-span-9">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="eyebrow text-slate dark:text-dusk-300">
                  {selectedAlbumId !== null && selectedAlbumId > 0 ? "Album" : "Gallery"}
                </p>
                <h2 className="break-words font-display text-xl font-semibold text-charcoal dark:text-white">
                  {albumTitle}{" "}
                  <span className="text-sm font-normal tabular-nums text-slate dark:text-dusk-300">
                    {albumCount}
                  </span>
                </h2>
                {currentAlbum?.description && (
                  <p
                    className="mt-0.5 line-clamp-2 text-sm text-slate dark:text-dusk-300"
                    title={currentAlbum.description}
                  >
                    {currentAlbum.description}
                  </p>
                )}
              </div>
              {canEdit && selectedAlbumId !== null && selectedAlbumId > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddPhotosModal(true)}
                  className="btn-ghost-sm"
                >
                  <Icon name="add" size={16} />
                  Add to album
                </button>
              )}
            </div>

            <PhotoGallery
              photos={favoritesOnly ? favorites.photos : filteredPhotos}
              openPhotoId={openPhotoId}
              onOpenPhotoHandled={onOpenPhotoHandled}
              canEdit={canEdit}
              favoritesOnly={favoritesOnly}
              onFavoritesOnlyChange={(value) => {
                setFavoritesOnly(value);
                resetFavoritesPage();
              }}
              favoritesTotal={favorites.total}
              favoriteOverrides={favoriteOverrides}
              onFavoriteOverrideChange={handleFavoriteOverride}
              albums={albums}
              onPhotoDeleted={() => {
                queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
                queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
                refreshCurrentPhotoView();
              }}
              onPhotoUpdated={() => {
                queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
                refreshCurrentPhotoView();
              }}
              onPhotosAddedToAlbum={() => {
                queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
                refreshCurrentPhotoView();
                toast.success("Photos added to album");
              }}
              onSetCoverPhoto={async (photoId: number) => {
                try {
                  await tripService.updateCoverPhoto(trip.id, photoId);
                  toast.success("Cover photo updated");
                  queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
                  queryClient.invalidateQueries({ queryKey: ["trips"] });
                } catch {
                  toast.error("Couldn't set cover photo. Try again.");
                }
              }}
              coverPhotoId={trip.coverPhotoId}
              totalPhotosInView={
                favoritesOnly ? favorites.total : activePagination.total
              }
              onLoadAllPhotos={async () => {
                toast.error(
                  "Loading all photos at once is not available with paged view. Use page navigation instead."
                );
              }}
              currentAlbumId={selectedAlbumId}
              onPhotosRemovedFromAlbum={() => {
                queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
                refreshCurrentPhotoView();
                toast.success("Photos removed from album");
              }}
              onSortChange={(sortBy, sortOrder) => {
                setFavSort({ by: sortBy, order: sortOrder });
                resetFavoritesPage();
                onPhotoSortChange(sortBy, sortOrder);
              }}
              onFavoriteChanged={() => {
                queryClient.invalidateQueries({ queryKey: highlightsKey(tripId) });
                queryClient.invalidateQueries({ queryKey: favoritePhotosKey(tripId) });
                queryClient.invalidateQueries({ queryKey: ["story-photos", tripId] });
              }}
              initialSortBy={initialSortBy}
              initialSortOrder={initialSortOrder}
              tripId={trip.id}
            />

            {/* Pagination controls */}
            {favoritesOnly ? (
              <Pagination
                currentPage={favorites.currentPage}
                totalPages={favorites.totalPages}
                pageNumbers={favorites.pageNumbers}
                onPageChange={favorites.goToPage}
                onPrevious={favorites.previousPage}
                onNext={favorites.nextPage}
                hasPreviousPage={favorites.hasPreviousPage}
                hasNextPage={favorites.hasNextPage}
                loading={favorites.isFetching}
                rangeStart={favorites.rangeStart}
                rangeEnd={favorites.rangeEnd}
                total={favorites.total}
                className="mt-4"
              />
            ) : (
              activePagination.totalPages > 1 && (
                <Pagination
                  currentPage={activePagination.currentPage}
                  totalPages={activePagination.totalPages}
                  pageNumbers={activePagination.pageNumbers}
                  onPageChange={activePagination.goToPage}
                  onPrevious={activePagination.previousPage}
                  onNext={activePagination.nextPage}
                  hasPreviousPage={activePagination.hasPreviousPage}
                  hasNextPage={activePagination.hasNextPage}
                  loading={activePagination.loading}
                  rangeStart={activePagination.rangeStart}
                  rangeEnd={activePagination.rangeEnd}
                  total={activePagination.total}
                  className="mt-4"
                />
              )
            )}
            {!favoritesOnly && selectedAlbumId === -1 && filteredPhotos.length === 0 && (
              <EmptyState.Compact icon="photos" message="All photos are sorted into albums." />
            )}
          </div>
        </div>
      )}

      {view === "timeline" && (
        <div {...viewPanelProps("timeline")} className="panel">
          <h2 className="mb-4 font-display text-xl font-semibold text-charcoal dark:text-white">
            Photos by day
          </h2>
          <ErrorBoundary>
            <Suspense fallback={viewFallback("Loading photo timeline…")}>
              <PhotoTimeline
                tripId={trip.id}
                tripTimezone={trip.timezone || undefined}
                tripStartDate={trip.startDate || undefined}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}

      {view === "map" && (
        <div {...viewPanelProps("map")} className="panel">
          <h2 className="mb-4 font-display text-xl font-semibold text-charcoal dark:text-white">
            Photo map
          </h2>
          <ErrorBoundary>
            <Suspense fallback={viewFallback("Loading photo map…")}>
              <PhotosMapView
                tripId={trip.id}
                fetchAllPhotos
                onPhotoClick={(photo) => setMapPhoto(photo)}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}

      {view === "highlights" && (
        <div {...viewPanelProps("highlights")} className="panel">
          <h2 className="mb-4 font-display text-xl font-semibold text-charcoal dark:text-white">
            Highlights
          </h2>
          <TripHighlights
            tripId={trip.id}
            favoriteOverrides={favoriteOverrides}
            onFavoriteOverrideChange={handleFavoriteOverride}
          />
        </div>
      )}

      {/* Photo opened from the map */}
      {mapPhoto && (
        <Suspense fallback={null}>
          <PhotoLightbox
            photo={mapPhoto}
            photos={[mapPhoto]}
            getPhotoUrl={getMapPhotoUrl}
            tripId={trip.id}
            onClose={() => setMapPhoto(null)}
            onNavigate={setMapPhoto}
          />
        </Suspense>
      )}

      {/* Add photos: the upload dialog, also opened by a drop anywhere on the tab */}
      {canEdit && showUploadModal && (
        <Suspense fallback={null}>
          <PhotoUploadModal
            isOpen
            onClose={() => {
              setShowUploadModal(false);
              setPendingFiles(null);
            }}
            tripId={trip.id}
            onPhotoUploaded={async () => {
              await queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
              await queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
              await onRefreshImmichAssetIds();
              refreshCurrentPhotoView();
            }}
            tripStartDate={trip.startDate || undefined}
            tripEndDate={trip.endDate || undefined}
            tripTimezone={trip.timezone}
            existingImmichAssetIds={existingImmichAssetIds}
            existingGooglePhotosIds={existingGooglePhotosIds}
            initialFiles={pendingFiles}
            onInitialFilesConsumed={() => setPendingFiles(null)}
          />
        </Suspense>
      )}

      {canEdit && isDraggingFiles && (
        <DragDropUpload
          overlay
          onFilesSelected={handleFilesDropped}
          accept="image/*,video/*,.dng"
          multiple
        />
      )}

      {/* Album Modal */}
      {showAlbumModal && (
        <AlbumModal
          album={editingAlbum || undefined}
          tripId={trip.id}
          onSave={handleSaveAlbum}
          onClose={() => {
            setShowAlbumModal(false);
            setEditingAlbum(null);
          }}
          onUpdate={() => {
            queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
          }}
        />
      )}

      {/* Add Photos to Album Modal */}
      {showAddPhotosModal && selectedAlbumId && selectedAlbumId > 0 && (
        <AddPhotosToAlbumModal
          tripId={trip.id}
          albumId={selectedAlbumId}
          albumName={currentAlbum?.name ?? "Album"}
          existingPhotoIds={albumPhotoIds}
          onClose={() => setShowAddPhotosModal(false)}
          onPhotosAdded={() => {
            queryClient.invalidateQueries({ queryKey: ["albums"] });
      queryClient.invalidateQueries({ queryKey: ["album"] });
            refreshCurrentPhotoView();
            toast.success("Photos added to album");
          }}
        />
      )}

      {/* Auto-link photos to activities by capture time */}
      {showAutoLinkModal && (
        // Own boundary: the chunk loading must not swap the whole tab for the
        // page-level fallback.
        <Suspense fallback={null}>
          <PhotoActivityAutoLinkModal
            isOpen
            onClose={() => setShowAutoLinkModal(false)}
            tripId={trip.id}
            tripTimezone={trip.timezone}
          />
        </Suspense>
      )}
    </div>
  );
}
