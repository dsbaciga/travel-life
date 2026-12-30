import type { ImmichAlbum, ImmichFilters } from "../../types/immich";
import { secondaryButtonClass, tabClass } from "./immichBrowserHelpers";

interface ImmichFilterBarProps {
  view: "assets" | "albums";
  onViewChange: (view: "assets" | "albums") => void;
  filters: ImmichFilters;
  onUpdateFilters: (patch: Partial<ImmichFilters>) => void;
  onClearFilters: () => void;
  searchText: string;
  onSearchTextChange: (value: string) => void;
  onSubmitSearch: () => void;
  showFilters: boolean;
  onToggleShowFilters: () => void;
  hasActiveFilters: boolean;
  tripDates: { from: string; to: string } | null;
  datesMatchTrip: boolean;
  imagesOnly: boolean;
  albums: ImmichAlbum[];
  smartActive: boolean;
  activeAlbumName: string | undefined;
  albumSearchTerm: string;
  onAlbumSearchTermChange: (value: string) => void;
}

export function ImmichFilterBar({
  view,
  onViewChange,
  filters,
  onUpdateFilters,
  onClearFilters,
  searchText,
  onSearchTextChange,
  onSubmitSearch,
  showFilters,
  onToggleShowFilters,
  hasActiveFilters,
  tripDates,
  datesMatchTrip,
  imagesOnly,
  albums,
  smartActive,
  activeAlbumName,
  albumSearchTerm,
  onAlbumSearchTermChange,
}: ImmichFilterBarProps) {
  return (
    <div className="p-3 sm:px-6 sm:py-4 border-b border-gray-200 dark:border-dusk-700 bg-white dark:bg-dusk-800 md:[@media(min-height:700px)]:sticky md:[@media(min-height:700px)]:top-0 md:[@media(min-height:700px)]:z-10">
      {/* View Tabs */}
      <div className="flex gap-2 mb-3 sm:mb-4">
        <button onClick={() => onViewChange("assets")} type="button" className={tabClass(view === "assets")}>
          All photos
        </button>
        <button onClick={() => onViewChange("albums")} type="button" className={tabClass(view === "albums")}>
          Albums
        </button>
      </div>

      {/* Search and Filters */}
      {view === "assets" && (
        <div className="space-y-3" role="search" aria-label="Filter Immich photos">
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <select
              value={filters.searchMode ?? "filename"}
              onChange={(e) =>
                onUpdateFilters({ searchMode: e.target.value === "smart" ? "smart" : "filename" })
              }
              aria-label="Search mode"
              className="input w-auto"
            >
              <option value="filename">File name</option>
              <option value="smart">Smart</option>
            </select>
            <input
              type="text"
              value={searchText}
              onChange={(e) => onSearchTextChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onSubmitSearch()}
              maxLength={200}
              placeholder={
                filters.searchMode === "smart"
                  ? "Describe what is in the photo, e.g. beach sunset…"
                  : "Search by file name…"
              }
              aria-label="Search assets"
              className="flex-1 min-w-0 basis-40 px-4 py-2 border border-gray-300 dark:border-dusk-600 rounded-lg bg-white dark:bg-dusk-700 text-gray-900 dark:text-white"
            />
            <button
              onClick={onSubmitSearch}
              type="button"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              Search
            </button>
            <button
              type="button"
              onClick={onToggleShowFilters}
              aria-expanded={showFilters}
              className={`md:hidden ${secondaryButtonClass}`}
            >
              Filters{hasActiveFilters ? " •" : ""}
            </button>
          </div>

          <div
            className={`${showFilters ? "flex" : "hidden"} md:flex flex-wrap items-end gap-3`}
          >
            <label className="flex flex-col text-xs text-gray-600 dark:text-dusk-400">
              From
              <input
                type="date"
                value={filters.dateFrom ?? ""}
                max={filters.dateTo || undefined}
                onChange={(e) => onUpdateFilters({ dateFrom: e.target.value || undefined })}
                aria-label="From date"
                className="input mt-1"
              />
            </label>
            <label className="flex flex-col text-xs text-gray-600 dark:text-dusk-400">
              To
              <input
                type="date"
                value={filters.dateTo ?? ""}
                min={filters.dateFrom || undefined}
                onChange={(e) => onUpdateFilters({ dateTo: e.target.value || undefined })}
                aria-label="To date"
                className="input mt-1"
              />
            </label>
            {tripDates && (
              <button
                type="button"
                onClick={() => onUpdateFilters({ dateFrom: tripDates.from, dateTo: tripDates.to })}
                aria-pressed={datesMatchTrip}
                className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                  datesMatchTrip
                    ? "bg-blue-600 text-white"
                    : "bg-gray-200 dark:bg-dusk-700 text-gray-700 dark:text-dusk-300 hover:bg-gray-300 dark:hover:bg-dusk-600"
                }`}
              >
                This trip&apos;s dates
              </button>
            )}
            <label className="flex items-center gap-2 px-3 py-2 bg-gray-200 dark:bg-dusk-700 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(filters.isFavorite)}
                onChange={(e) => onUpdateFilters({ isFavorite: e.target.checked || undefined })}
                className="rounded"
              />
              <span className="text-sm text-gray-700 dark:text-dusk-300 whitespace-nowrap">
                Favourites only
              </span>
            </label>
            {!imagesOnly && (
              <label className="flex flex-col text-xs text-gray-600 dark:text-dusk-400">
                Type
                <select
                  value={filters.type ?? ""}
                  onChange={(e) =>
                    onUpdateFilters({
                      type: e.target.value === "IMAGE" || e.target.value === "VIDEO" ? e.target.value : undefined,
                    })
                  }
                  aria-label="Media type"
                  className="input mt-1"
                >
                  <option value="">Photos and videos</option>
                  <option value="IMAGE">Photos</option>
                  <option value="VIDEO">Videos</option>
                </select>
              </label>
            )}
            <label className="flex flex-col text-xs text-gray-600 dark:text-dusk-400">
              Immich album
              <select
                value={filters.albumId ?? ""}
                onChange={(e) => onUpdateFilters({ albumId: e.target.value || undefined })}
                aria-label="Immich album"
                className="input mt-1 max-w-[14rem]"
              >
                <option value="">Any album</option>
                {albums.map((album) => (
                  <option key={album.id} value={album.id}>
                    {album.albumName}
                  </option>
                ))}
              </select>
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className={secondaryButtonClass}
              >
                Clear filters
              </button>
            )}
          </div>
          {smartActive && (
            <p className="text-xs text-gray-600 dark:text-dusk-400">
              Sorted by relevance. Smart search needs Immich&apos;s machine learning.
            </p>
          )}
          {filters.albumId && (
            <p className="text-xs text-gray-600 dark:text-dusk-400">
              Showing album {activeAlbumName ? `"${activeAlbumName}"` : "from Immich"}
            </p>
          )}
        </div>
      )}
      {view === "albums" && (
        <div className="flex gap-2">
          <input
            type="text"
            value={albumSearchTerm}
            onChange={(e) => onAlbumSearchTermChange(e.target.value)}
            placeholder="Search albums…"
            aria-label="Search albums"
            className="flex-1 px-4 py-2 border border-gray-300 dark:border-dusk-600 rounded-lg bg-white dark:bg-dusk-700 text-gray-900 dark:text-white"
          />
        </div>
      )}
    </div>
  );
}
