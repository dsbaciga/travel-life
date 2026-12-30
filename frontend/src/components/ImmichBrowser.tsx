import { useState, useEffect, useMemo, useRef, useCallback, useId } from "react";
import toast from "react-hot-toast";
import immichService from "../services/immich.service";
import type {
  ImmichAsset,
  ImmichAlbum,
  ImmichFilters,
  ImmichBulkSummary,
} from "../types/immich";
import { getFullAssetUrl } from "../lib/config";
import { getAccessToken } from "../lib/axios";
import { extractDatePortion } from "../utils/timezone";
import { useTimezoneResolver } from "../hooks/useTimezoneResolver";
import ImmichBulkImportDialog from "./ImmichBulkImportDialog";
import Icon from "./ui/Icon";

interface ImmichBrowserProps {
  onSelect: (assets: ImmichAsset[]) => Promise<void>;
  onImportAlbum?: (album: ImmichAlbum, assets: ImmichAsset[]) => Promise<void>;
  onClose: () => void;
  tripStartDate?: string;
  tripEndDate?: string;
  /** The trip's timezone; the date filters are read as whole days in it. */
  tripTimezone?: string | null;
  /** Assets to hide entirely (for example ones already on the entry being edited). */
  excludeAssetIds?: Set<string>;
  /** Assets to show but mark as already linked and keep from being selected. */
  linkedAssetIds?: Set<string>;
  /** Hide videos and keep them out of "select all", for callers that only accept still photos. */
  imagesOnly?: boolean;
  /**
   * The trip photos are being linked to. Lets the server flag assets that are
   * already linked, and enables "Link all matching" (with `onBulkImported`).
   */
  tripId?: number;
  /** Called after a bulk import so the caller can refresh its photo lists. */
  onBulkImported?: (summary: ImmichBulkSummary) => void;
}

import {
  ITEMS_PER_PAGE,
  requireArrayField,
  secondaryButtonClass,
  type ThumbnailCache,
} from "./immich/immichBrowserHelpers";
import { ImmichFilterBar } from "./immich/ImmichFilterBar";
import { ImmichAlbumList } from "./immich/ImmichAlbumList";
import { ImmichAssetGrid } from "./immich/ImmichAssetGrid";

export default function ImmichBrowser({
  onSelect,
  onImportAlbum,
  onClose,
  tripStartDate,
  tripEndDate,
  tripTimezone,
  excludeAssetIds,
  linkedAssetIds,
  imagesOnly = false,
  tripId,
  onBulkImported,
}: ImmichBrowserProps) {
  const resolveTz = useTimezoneResolver();
  const headingId = useId();

  // The trip's start/end are date-only values: take the calendar day as written
  // and never run them through a timezone conversion.
  const tripDates = useMemo(
    () =>
      tripStartDate && tripEndDate
        ? { from: extractDatePortion(tripStartDate), to: extractDatePortion(tripEndDate) }
        : null,
    [tripStartDate, tripEndDate]
  );

  const [assets, setAssets] = useState<ImmichAsset[]>([]);
  const [albums, setAlbums] = useState<ImmichAlbum[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<"assets" | "albums">("assets");
  const [albumSearchTerm, setAlbumSearchTerm] = useState("");
  // Filters start on the trip's dates when the caller knows them, as before.
  const [filters, setFilters] = useState<ImmichFilters>(() => ({
    dateFrom: tripDates?.from,
    dateTo: tripDates?.to,
  }));
  // What is typed in the search box; it becomes a filter on Search / Enter.
  const [searchText, setSearchText] = useState("");
  const [showBulkDialog, setShowBulkDialog] = useState(false);
  // Below the md breakpoint the filters sit behind a toggle so the photo grid keeps room.
  const [showFilters, setShowFilters] = useState(false);
  // Use only Map for selection (stores both ID and data, avoiding redundant Set)
  const [selectedAssetsMap, setSelectedAssetsMap] = useState<Map<string, ImmichAsset>>(
    new Map()
  );
  const [thumbnailCache, setThumbnailCache] = useState<ThumbnailCache>({});
  // Mirrors thumbnailCache so the thumbnail-loading effect can read the latest
  // value without depending on it (depending on it would re-run the effect
  // every time a thumbnail loads, since that effect itself updates the cache).
  const thumbnailCacheRef = useRef<ThumbnailCache>({});
  // Track blob URLs for cleanup (avoids stale closure issues)
  const blobUrlsRef = useRef<string[]>([]);
  // Only the newest request may write results, so a slow earlier page cannot
  // overwrite the page the user has since moved to.
  const requestIdRef = useRef(0);

  const [currentPage, setCurrentPage] = useState(1);
  const [hasMoreAssets, setHasMoreAssets] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [isLinking, setIsLinking] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isLinking && !showBulkDialog) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isLinking, showBulkDialog, onClose]);

  const effectiveFilters = useMemo<ImmichFilters>(() => {
    const next: ImmichFilters = { ...filters };
    if (imagesOnly) next.type = "IMAGE";
    if (next.searchMode !== "smart") delete next.searchMode;
    if (next.dateFrom || next.dateTo) next.timezone = resolveTz(tripTimezone);
    return next;
  }, [filters, imagesOnly, resolveTz, tripTimezone]);

  const updateFilters = (patch: Partial<ImmichFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setCurrentPage(1);
  };

  const submitSearch = () => {
    updateFilters({ text: searchText.trim() || undefined });
  };

  const isAssetLinked = useCallback(
    (asset: ImmichAsset) => Boolean(asset.alreadyLinked || linkedAssetIds?.has(asset.id)),
    [linkedAssetIds]
  );

  const filteredAlbums = useMemo(() => {
    if (!albumSearchTerm.trim()) {
      return albums;
    }
    return albums.filter((album) =>
      album.albumName.toLowerCase().includes(albumSearchTerm.toLowerCase())
    );
  }, [albums, albumSearchTerm]);

  // Hide excluded assets (and videos, when imagesOnly). Already-linked assets
  // stay visible, marked, so the user can see what a trip already has.
  const displayAssets = useMemo(() => {
    const candidates = imagesOnly ? assets.filter((asset) => asset.type !== "VIDEO") : assets;
    if (!excludeAssetIds || excludeAssetIds.size === 0) {
      return candidates;
    }
    return candidates.filter((asset) => !excludeAssetIds.has(asset.id));
  }, [assets, excludeAssetIds, imagesOnly]);

  const selectableAssets = useMemo(
    () => displayAssets.filter((asset) => !isAssetLinked(asset)),
    [displayAssets, isAssetLinked]
  );

  // Keep the ref in sync so other effects can read the latest cache
  // without needing to depend on (and re-run for) every cache update.
  useEffect(() => {
    thumbnailCacheRef.current = thumbnailCache;
  }, [thumbnailCache]);

  // Load thumbnails with authentication
  useEffect(() => {
    const loadThumbnails = async () => {
      const token = getAccessToken();
      if (!token) {
        console.error("[ImmichBrowser] No access token found");
        return;
      }

      for (const asset of assets) {
        // Skip if already cached
        if (thumbnailCacheRef.current[asset.id]) {
          continue;
        }

        try {
          const fullUrl = getFullAssetUrl(asset.thumbnailUrl);
          if (!fullUrl) continue;

          const response = await fetch(fullUrl, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (!response.ok) {
            console.error(
              `[ImmichBrowser] Failed to fetch thumbnail ${asset.id}:`,
              response.status,
              response.statusText
            );
            continue;
          }

          const blob = await response.blob();
          const blobUrl = URL.createObjectURL(blob);

          // Track blob URL for cleanup
          blobUrlsRef.current.push(blobUrl);

          setThumbnailCache((prev) => ({
            ...prev,
            [asset.id]: blobUrl,
          }));
        } catch (error) {
          console.error(
            `[ImmichBrowser] Error loading thumbnail ${asset.id}:`,
            error
          );
        }
      }
    };

    if (assets.length > 0) {
      loadThumbnails();
    }
  }, [assets]);

  // Cleanup blob URLs on unmount (separate effect to avoid stale closure)
  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      blobUrlsRef.current = [];
    };
  }, []);

  // The album list feeds both the Albums tab and the album filter.
  useEffect(() => {
    let cancelled = false;
    immichService
      .getAlbums(false)
      .then((result) => {
        if (!cancelled) setAlbums(requireArrayField(result.albums, "albums"));
      })
      .catch((error) => {
        console.error("[ImmichBrowser] Failed to load albums:", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // One server-side filtered page. Changing a filter, the page, or the
  // reload key fetches again; nothing is downloaded ahead of the page shown.
  useEffect(() => {
    if (view !== "assets") return;
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setLoadError(null);
    immichService
      .queryAssets({
        filters: effectiveFilters,
        page: currentPage,
        size: ITEMS_PER_PAGE,
        tripId,
      })
      .then((result) => {
        if (requestId !== requestIdRef.current) return;
        setAssets(requireArrayField(result.assets, "assets"));
        setHasMoreAssets(Boolean(result.hasMore));
      })
      .catch((error: unknown) => {
        if (requestId !== requestIdRef.current) return;
        console.error("[ImmichBrowser] Failed to load Immich data:", error);
        setAssets([]);
        setHasMoreAssets(false);
        setLoadError(
          error instanceof Error && error.message
            ? error.message
            : "Couldn't load photos from Immich. Check your Immich settings."
        );
      })
      .finally(() => {
        if (requestId === requestIdRef.current) setIsLoading(false);
      });
  }, [view, effectiveFilters, currentPage, tripId, reloadKey]);

  const handleSelectAsset = (asset: ImmichAsset) => {
    if (isAssetLinked(asset)) return;
    setSelectedAssetsMap((prev) => {
      const newMap = new Map(prev);
      if (newMap.has(asset.id)) {
        newMap.delete(asset.id);
      } else {
        newMap.set(asset.id, asset);
      }
      return newMap;
    });
  };

  const handleConfirmSelection = async () => {
    if (isLinking) return;
    const selectedAssets = Array.from(selectedAssetsMap.values());
    if (selectedAssets.length > 0) {
      setIsLinking(true);
      try {
        await onSelect(selectedAssets);
      } catch (error) {
        console.error("[ImmichBrowser] Error during photo linking:", error);
      } finally {
        setIsLinking(false);
      }
    }
  };

  const handleSelectAllOnPage = () => {
    setSelectedAssetsMap((prev) => {
      const newMap = new Map(prev);
      selectableAssets.forEach((asset) => newMap.set(asset.id, asset));
      return newMap;
    });
  };

  const handleDeselectAllOnPage = () => {
    setSelectedAssetsMap((prev) => {
      const newMap = new Map(prev);
      displayAssets.forEach((asset) => newMap.delete(asset.id));
      return newMap;
    });
  };

  const handleDeselectAll = () => {
    setSelectedAssetsMap(new Map());
  };

  const allPageAssetsSelected =
    selectableAssets.length > 0 &&
    selectableAssets.every((asset) => selectedAssetsMap.has(asset.id));

  const handleBrowseAlbum = (albumId: string) => {
    updateFilters({ albumId });
    setView("assets");
  };

  const handleImportAlbumClick = async (album: ImmichAlbum) => {
    if (!onImportAlbum) return;

    setIsLoading(true);
    try {
      // Load all assets in the album
      const albumData = await immichService.getAlbumById(album.id);
      const albumAssets = requireArrayField(albumData.assets, "assets");

      if (albumAssets.length === 0) {
        toast("This album has no photos to import.");
        return;
      }

      await onImportAlbum(album, albumAssets);
    } catch (error) {
      console.error("Failed to import album:", error);
      toast.error("Couldn't import album. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const bulkEnabled = tripId !== undefined && Boolean(onBulkImported) && !imagesOnly;
  // A smart search ranks the whole library by relevance; it has no bounded match set.
  const smartActive = filters.searchMode === "smart" && Boolean(filters.text);
  const activeAlbumName = filters.albumId
    ? albums.find((album) => album.id === filters.albumId)?.albumName
    : undefined;
  const datesMatchTrip =
    tripDates !== null &&
    filters.dateFrom === tripDates.from &&
    filters.dateTo === tripDates.to;
  const hasActiveFilters = Boolean(
    filters.dateFrom ||
      filters.dateTo ||
      filters.isFavorite ||
      filters.type ||
      filters.albumId ||
      filters.text
  );

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[90] p-2 sm:p-4">
      <div
        className="bg-white dark:bg-dusk-800 rounded-lg shadow-xl w-full max-w-6xl h-full md:h-5/6 flex flex-col overflow-hidden"
        style={{ overscrollBehavior: 'contain' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
      >
        {/* Title bar: the only thing pinned above the scrolling area */}
        <div className="px-3 py-1 sm:px-6 sm:py-3 border-b border-gray-200 dark:border-dusk-700 shrink-0">
          <div className="flex justify-between items-center gap-2">
            <h2 id={headingId} className="text-lg sm:text-2xl font-bold text-gray-900 dark:text-white">
              Browse Immich library
            </h2>
            <button
              onClick={onClose}
              disabled={isLinking}
              type="button"
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-700 dark:text-dusk-400 dark:hover:text-dusk-200 hover:bg-gray-100 dark:hover:bg-dusk-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Icon name="close" size={24} />
            </button>
          </div>
        </div>

        {/*
          Tabs, search, filters and the grid scroll together, so the controls can
          never crowd the photos off a small or short (landscape) screen. On a
          large, tall window the controls stay stuck to the top instead.
        */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        <ImmichFilterBar
          view={view}
          onViewChange={setView}
          filters={filters}
          onUpdateFilters={updateFilters}
          onClearFilters={() => {
            setFilters({});
            setSearchText("");
            setCurrentPage(1);
          }}
          searchText={searchText}
          onSearchTextChange={setSearchText}
          onSubmitSearch={submitSearch}
          showFilters={showFilters}
          onToggleShowFilters={() => setShowFilters((v) => !v)}
          hasActiveFilters={hasActiveFilters}
          tripDates={tripDates}
          datesMatchTrip={datesMatchTrip}
          imagesOnly={imagesOnly}
          albums={albums}
          smartActive={smartActive}
          activeAlbumName={activeAlbumName}
          albumSearchTerm={albumSearchTerm}
          onAlbumSearchTermChange={setAlbumSearchTerm}
        />

        {/* Content */}
        <div className="p-3 sm:p-6">
          {view === "albums" ? (
            <ImmichAlbumList
              albums={filteredAlbums}
              onImportAlbum={onImportAlbum ? handleImportAlbumClick : undefined}
              onBrowseAlbum={handleBrowseAlbum}
            />
          ) : isLoading ? (
            <div className="flex justify-center items-center py-12">
              <p className="text-gray-600 dark:text-dusk-400">Loading</p>
            </div>
          ) : loadError ? (
            <div className="text-center py-12" role="alert">
              <p className="text-red-600 dark:text-red-400 mb-3">{loadError}</p>
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={secondaryButtonClass}>
                Try again
              </button>
            </div>
          ) : (
            <ImmichAssetGrid
              assets={assets}
              displayAssets={displayAssets}
              selectableCount={selectableAssets.length}
              selectedAssetsMap={selectedAssetsMap}
              allPageAssetsSelected={allPageAssetsSelected}
              thumbnailCache={thumbnailCache}
              isAssetLinked={isAssetLinked}
              bulkEnabled={bulkEnabled}
              smartActive={smartActive}
              hasActiveFilters={hasActiveFilters}
              currentPage={currentPage}
              hasMoreAssets={hasMoreAssets}
              onSelectAsset={handleSelectAsset}
              onSelectAllOnPage={handleSelectAllOnPage}
              onDeselectAllOnPage={handleDeselectAllOnPage}
              onDeselectAll={handleDeselectAll}
              onOpenBulkDialog={() => setShowBulkDialog(true)}
              onPreviousPage={() => setCurrentPage((p) => Math.max(1, p - 1))}
              onNextPage={() => setCurrentPage((p) => p + 1)}
            />
          )}
        </div>
        </div>

        {/* Footer. On phones the count is already on the Link button, so the line of text is dropped. */}
        <div className="p-3 sm:px-6 sm:py-4 border-t border-gray-200 dark:border-dusk-700 flex flex-col sm:flex-row justify-between items-center gap-2 sm:gap-4 shrink-0">
          <p className="hidden sm:block text-sm text-gray-600 dark:text-dusk-400 text-left">
            {selectedAssetsMap.size > 0
              ? `${selectedAssetsMap.size} ${
                  selectedAssetsMap.size === 1 ? "photo" : "photos"
                } selected`
              : "Select photos to continue"}
          </p>
          <div className="flex gap-2 w-full sm:w-auto">
            <button
              onClick={onClose}
              disabled={isLinking}
              type="button"
              className="flex-1 sm:flex-none px-4 py-2 bg-gray-200 dark:bg-dusk-700 text-gray-700 dark:text-dusk-300 hover:bg-gray-300 dark:hover:bg-dusk-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmSelection}
              disabled={selectedAssetsMap.size === 0 || isLinking}
              type="button"
              className="flex-1 sm:flex-none px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg transition-colors disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isLinking ? (
                "Linking…"
              ) : (
                <>
                  Link{" "}
                  {selectedAssetsMap.size > 0 ? `${selectedAssetsMap.size} ` : ""}
                  Photo{selectedAssetsMap.size !== 1 ? "s" : ""}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {showBulkDialog && tripId !== undefined && (
        <ImmichBulkImportDialog
          tripId={tripId}
          filters={effectiveFilters}
          onFinished={(summary) => {
            onBulkImported?.(summary);
            // Re-read the page so freshly linked assets show as linked.
            setReloadKey((k) => k + 1);
          }}
          onClose={() => setShowBulkDialog(false)}
        />
      )}
    </div>
  );
}
