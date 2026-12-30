import type { ImmichAsset } from "../../types/immich";
import Icon from "../ui/Icon";
import {
  formatAssetDuration,
  secondaryButtonClass,
  type ThumbnailCache,
} from "./immichBrowserHelpers";

function PaginationControls({
  currentPage,
  hasMore,
  onPrevious,
  onNext,
  className,
}: {
  currentPage: number;
  hasMore: boolean;
  onPrevious: () => void;
  onNext: () => void;
  className?: string;
}) {
  return (
    <div className={`flex justify-center items-center gap-4 ${className ?? ""}`}>
      <button
        onClick={onPrevious}
        disabled={currentPage === 1}
        type="button"
        className="px-4 py-2 bg-gray-200 dark:bg-dusk-700 text-gray-700 dark:text-dusk-300 hover:bg-gray-300 dark:hover:bg-dusk-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Previous
      </button>
      <span className="text-sm text-gray-600 dark:text-dusk-400">Page {currentPage}</span>
      <button
        onClick={onNext}
        disabled={!hasMore}
        type="button"
        className="px-4 py-2 bg-gray-200 dark:bg-dusk-700 text-gray-700 dark:text-dusk-300 hover:bg-gray-300 dark:hover:bg-dusk-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Next
      </button>
    </div>
  );
}

interface ImmichAssetGridProps {
  assets: ImmichAsset[];
  displayAssets: ImmichAsset[];
  selectableCount: number;
  selectedAssetsMap: Map<string, ImmichAsset>;
  allPageAssetsSelected: boolean;
  thumbnailCache: ThumbnailCache;
  isAssetLinked: (asset: ImmichAsset) => boolean;
  bulkEnabled: boolean;
  smartActive: boolean;
  hasActiveFilters: boolean;
  currentPage: number;
  hasMoreAssets: boolean;
  onSelectAsset: (asset: ImmichAsset) => void;
  onSelectAllOnPage: () => void;
  onDeselectAllOnPage: () => void;
  onDeselectAll: () => void;
  onOpenBulkDialog: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

export function ImmichAssetGrid({
  assets,
  displayAssets,
  selectableCount,
  selectedAssetsMap,
  allPageAssetsSelected,
  thumbnailCache,
  isAssetLinked,
  bulkEnabled,
  smartActive,
  hasActiveFilters,
  currentPage,
  hasMoreAssets,
  onSelectAsset,
  onSelectAllOnPage,
  onDeselectAllOnPage,
  onDeselectAll,
  onOpenBulkDialog,
  onPreviousPage,
  onNextPage,
}: ImmichAssetGridProps) {
  return (
    <>
      {/* Selection Controls */}
      {displayAssets.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            onClick={allPageAssetsSelected ? onDeselectAllOnPage : onSelectAllOnPage}
            disabled={selectableCount === 0}
            type="button"
            className={secondaryButtonClass}
          >
            {allPageAssetsSelected ? "Deselect All on Page" : "Select All on Page"}
          </button>
          {bulkEnabled && (
            <>
              <button
                onClick={onOpenBulkDialog}
                disabled={smartActive}
                type="button"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Link all matching…
              </button>
              {smartActive && (
                <span className="self-center text-xs text-gray-600 dark:text-dusk-400">
                  Smart search ranks your whole library, so there is no set to link; select photos individually.
                </span>
              )}
            </>
          )}
          {selectedAssetsMap.size > 0 && (
            <>
              <button
                onClick={onDeselectAll}
                type="button"
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors text-sm"
              >
                Deselect all
              </button>
              <div className="px-4 py-2 bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-100 rounded-lg text-sm font-medium">
                {selectedAssetsMap.size} selected
              </div>
            </>
          )}
        </div>
      )}

      {/* Pagination Controls - Top */}
      {(currentPage > 1 || hasMoreAssets) && (
        <PaginationControls
          currentPage={currentPage}
          hasMore={hasMoreAssets}
          onPrevious={onPreviousPage}
          onNext={onNextPage}
          className="mb-6"
        />
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-4">
        {displayAssets.map((asset) => {
          const blobUrl = thumbnailCache[asset.id];
          const linked = isAssetLinked(asset);
          const selected = selectedAssetsMap.has(asset.id);
          return (
            <button
              key={asset.id}
              onClick={() => onSelectAsset(asset)}
              type="button"
              aria-disabled={linked}
              aria-pressed={selected}
              title={linked ? "Already linked to this trip" : undefined}
              className={`relative aspect-square rounded-lg overflow-hidden border-4 transition-transform ${
                selected
                  ? "border-blue-600 shadow-lg scale-105"
                  : "border-transparent hover:border-gray-300 dark:hover:border-dusk-600"
              } ${linked ? "cursor-default" : ""}`}
            >
              {blobUrl ? (
                <img
                  src={blobUrl}
                  alt={asset.originalFileName}
                  className={`w-full h-full object-cover ${linked ? "opacity-50" : ""}`}
                  width={300}
                  height={300}
                  loading="lazy"
                  onError={(e) =>
                    console.error(
                      `[ImmichBrowser] Image failed to load: ${asset.id}`,
                      e
                    )
                  }
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gray-200 dark:bg-dusk-700">
                  <div className="text-gray-400">Loading</div>
                </div>
              )}
              {linked && (
                <div className="absolute top-2 left-2 bg-green-600 text-white text-xs px-1.5 py-0.5 rounded">
                  Linked
                </div>
              )}
              {asset.isFavorite && (
                <div
                  className="absolute top-2 right-2 text-yellow-300 drop-shadow"
                  aria-label="Favourite"
                >
                  <Icon name="starFilled" />
                </div>
              )}
              {asset.type === "VIDEO" && (
                <>
                  {/* Video play icon overlay */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="bg-black/50 rounded-full p-2">
                      <Icon name="play" size={24} className="text-white" />
                    </div>
                  </div>
                  {/* Duration badge */}
                  {formatAssetDuration(asset.duration) && (
                    <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-1.5 py-0.5 rounded font-mono">
                      {formatAssetDuration(asset.duration)}
                    </div>
                  )}
                </>
              )}
              {selected && (
                <div className="absolute inset-0 bg-blue-600 bg-opacity-25 flex items-center justify-center">
                  <Icon name="success" size={48} className="text-white" />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {displayAssets.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-600 dark:text-dusk-400">
            {assets.length > 0
              ? "Everything on this page is already on the entry"
              : hasActiveFilters
                ? "No photos match these filters"
                : "No photos yet"}
          </p>
        </div>
      )}

      {/* Pagination Controls - Bottom */}
      {(currentPage > 1 || hasMoreAssets) && (
        <PaginationControls
          currentPage={currentPage}
          hasMore={hasMoreAssets}
          onPrevious={onPreviousPage}
          onNext={onNextPage}
          className="mt-6"
        />
      )}
    </>
  );
}
