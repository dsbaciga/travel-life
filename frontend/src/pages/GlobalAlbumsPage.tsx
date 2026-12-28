import { useState, useEffect, useMemo, useId, useCallback, useRef } from "react";
import LibraryBackLink from "../components/LibraryBackLink";
import { Link, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import photoService from "../services/photo.service";
import tripService from "../services/trip.service";
import { QUERY_KEY_ROOTS, queryKeys } from "../lib/queryKeys";
import type { AlbumWithTrip } from "../types/photo";
import toast from "react-hot-toast";
import { getFullAssetUrl } from "../lib/config";
import { getAccessToken } from "../lib/axios";
import { usePagedPagination } from "../hooks/usePagedPagination";
import Pagination from "../components/Pagination";
import tagService from "../services/tag.service";
import EmptyState, { EmptyIllustrations } from "../components/EmptyState";
import { formatTripDates } from "../utils/dateFormat";
import LinkButton from "../components/LinkButton";
import { stripMarkdown } from "../utils/stripMarkdown";
import Icon from "../components/ui/Icon";
import PageHeader from "../components/PageHeader";
import LoadingSpinner from "../components/LoadingSpinner";

type SortOption =
  | "tripDate-desc"
  | "tripDate-asc"
  | "name-asc"
  | "name-desc"
  | "photos-desc"
  | "photos-asc";

// Cache cover URLs to avoid refetching across navigations
const coverUrlCache = new Map<number, string>();
const COVER_URL_CACHE_MAX_SIZE = 100;

/** Evict oldest entries when cache exceeds max size, revoking blob URLs */
function enforceCacheLimit() {
  if (coverUrlCache.size <= COVER_URL_CACHE_MAX_SIZE) return;
  const keysToEvict = Array.from(coverUrlCache.keys()).slice(
    0,
    coverUrlCache.size - COVER_URL_CACHE_MAX_SIZE
  );
  for (const key of keysToEvict) {
    const url = coverUrlCache.get(key);
    if (url && url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
    }
    coverUrlCache.delete(key);
  }
}

export default function GlobalAlbumsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState<SortOption>("tripDate-desc");
  const [totalPhotos, setTotalPhotos] = useState(0);
  const [tripCount, setTripCount] = useState(0);
  const [totalAlbums, setTotalAlbums] = useState(0);
  const [coverPhotoUrls, setCoverPhotoUrls] = useState<{
    [key: number]: string;
  }>({});
  const [collapsedTrips, setCollapsedTrips] = useState<Set<number>>(new Set());
  const [loadingCovers, setLoadingCovers] = useState(true);
  const tripSectionIdPrefix = useId();
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [albumName, setAlbumName] = useState("");
  const [albumDescription, setAlbumDescription] = useState("");
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);

  const { data: allTags = [] } = useQuery({
    queryKey: [QUERY_KEY_ROOTS.tags],
    queryFn: () => tagService.getAllTags(),
  });

  const { data: tripsResponse } = useQuery({
    queryKey: queryKeys.trips.list({ limit: 1000 }),
    queryFn: () => tripService.getTrips({ limit: 1000 }),
  });
  const availableTrips = tripsResponse?.trips ?? [];

  const loadAlbumsPage = useCallback(
    async (skip: number, take: number) => {
      const sortedTagIds = [...selectedTagIds].sort((a, b) => a - b);
      const response = await queryClient.fetchQuery({
        queryKey: queryKeys.albums.globalPage({ skip, take, tagIds: sortedTagIds }),
        queryFn: () =>
          photoService.getAllAlbums({
            skip,
            take,
            tagIds: sortedTagIds,
          }),
      });

      setTotalPhotos(response.totalPhotos);
      setTripCount(response.tripCount);
      setTotalAlbums(response.totalAlbums);

      return {
        items: response.albums,
        total: response.totalAlbums,
        hasMore: response.hasMore,
      };
    },
    [queryClient, selectedTagIds]
  );

  const albumPagination = usePagedPagination<AlbumWithTrip>(loadAlbumsPage, {
    pageSize: 30,
    onError: () => toast.error("Couldn't load albums. Try again."),
  });
  const paginationRef = useRef(albumPagination);
  paginationRef.current = albumPagination;

  const albums = albumPagination.items;

  useEffect(() => {
    paginationRef.current.clear();
    paginationRef.current.loadInitial();
    setCoverPhotoUrls({});
    setCollapsedTrips(new Set());
  }, [selectedTagIds]);

  // Load cover photos with authentication for Immich photos
  useEffect(() => {
    const abortController = new AbortController();
    // Track blob URLs created by this effect run so we can revoke them on cleanup
    const blobUrlsCreated: string[] = [];

    const loadCoverPhotos = async () => {
      const token = getAccessToken();

      setLoadingCovers(true);
      const urls: { [key: number]: string } = {};

      await Promise.all(
        albums.map(async (album) => {
          if (!album.coverPhoto) return;

          // Use cached value if available
          if (coverUrlCache.has(album.id)) {
            urls[album.id] = coverUrlCache.get(album.id)!;
            return;
          }

          const photo = album.coverPhoto;

          // Local photo - use direct URL
          if (photo.source === "local" && photo.thumbnailPath) {
            const url = getFullAssetUrl(photo.thumbnailPath) || "";
            coverUrlCache.set(album.id, url);
            urls[album.id] = url;
          }
          // Immich photo - fetch with auth
          else if (photo.source === "immich" && photo.thumbnailPath) {
            if (!token) {
              return;
            }
            try {
              const fullUrl = getFullAssetUrl(photo.thumbnailPath);
              if (!fullUrl) return;

              const response = await fetch(fullUrl, {
                headers: { Authorization: `Bearer ${token}` },
                signal: abortController.signal,
              });

              if (response.ok) {
                const blob = await response.blob();
                const blobUrl = URL.createObjectURL(blob);
                blobUrlsCreated.push(blobUrl);
                coverUrlCache.set(album.id, blobUrl);
                urls[album.id] = blobUrl;
              }
            } catch (error) {
              // Ignore abort errors — expected on cleanup
              if (error instanceof DOMException && error.name === "AbortError") {
                return;
              }
              console.error(
                `Failed to load cover photo for album ${album.id}:`,
                error
              );
            }
          }
        })
      );

      // Enforce cache size limit to prevent unbounded memory growth
      enforceCacheLimit();

      if (!abortController.signal.aborted) {
        setCoverPhotoUrls((prev) => ({ ...prev, ...urls }));
        setLoadingCovers(false);
      }
    };

    if (albums.length > 0) {
      loadCoverPhotos();
    } else {
      setLoadingCovers(false);
    }

    return () => {
      // Abort in-flight fetch requests so no new blob URLs are created after cleanup
      abortController.abort();
      // Revoke blob URLs created during this effect run that aren't in the
      // module-level cache. Cached URLs are managed by enforceCacheLimit().
      const cachedValues = new Set(coverUrlCache.values());
      for (const url of blobUrlsCreated) {
        if (!cachedValues.has(url)) {
          URL.revokeObjectURL(url);
        }
      }
    };
  }, [albums]);

  // Use centralized date formatting utility
  const formatDateRange = (
    startDate: string | null,
    endDate: string | null
  ) => {
    return formatTripDates(startDate, endDate);
  };

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
  };

  const isInitialLoading = albumPagination.loading && albums.length === 0;

  // Filter and sort albums
  const filteredAlbums = useMemo(() => {
    let result = [...albums];

    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (album) =>
          album.name.toLowerCase().includes(query) ||
          (album.description &&
            album.description.toLowerCase().includes(query)) ||
          album.trip.title.toLowerCase().includes(query)
      );
    }

    // Tag filter (client-side safety, server already filters)
    if (selectedTagIds.length > 0) {
      result = result.filter((album) => {
        const tags = album.trip.tagAssignments?.map((t) => t.tag.id) || [];
        return selectedTagIds.every((id) => tags.includes(id));
      });
    }

    // Sort
    result.sort((a, b) => {
      try {
        switch (sortOption) {
          case "tripDate-desc":
            if (!a.trip.startDate && !b.trip.startDate) return 0;
            if (!a.trip.startDate) return 1;
            if (!b.trip.startDate) return -1;
            return String(b.trip.startDate).localeCompare(String(a.trip.startDate));
          case "tripDate-asc":
            if (!a.trip.startDate && !b.trip.startDate) return 0;
            if (!a.trip.startDate) return 1;
            if (!b.trip.startDate) return -1;
            return String(a.trip.startDate).localeCompare(String(b.trip.startDate));
          case "name-asc":
            return (a.name || '').localeCompare(b.name || '');
          case "name-desc":
            return (b.name || '').localeCompare(a.name || '');
          case "photos-desc":
            return (
              (b._count?.photoAssignments || 0) -
              (a._count?.photoAssignments || 0)
            );
          case "photos-asc":
            return (
              (a._count?.photoAssignments || 0) -
              (b._count?.photoAssignments || 0)
            );
          default:
            return 0;
        }
      } catch (error) {
        console.error('Error sorting albums:', error);
        return 0;
      }
    });

    return result;
  }, [albums, searchQuery, sortOption, selectedTagIds]);

  // Group albums by trip
  const albumsByTrip = useMemo(() => {
    const groups: Map<
      number,
      { trip: AlbumWithTrip["trip"]; albums: AlbumWithTrip[] }
    > = new Map();

    for (const album of filteredAlbums) {
      const tripId = album.trip.id;
      if (!groups.has(tripId)) {
        groups.set(tripId, { trip: album.trip, albums: [] });
      }
      groups.get(tripId)!.albums.push(album);
    }

    // Convert to array and sort trip groups
    // For name/photo sorts, still group by trip but sort trips by date
    // For date sorts, respect the asc/desc direction
    return Array.from(groups.values()).sort((a, b) => {
      try {
        if (!a.trip.startDate && !b.trip.startDate) return 0;
        if (!a.trip.startDate) return 1;
        if (!b.trip.startDate) return -1;

        // Only reverse for explicit date ascending sort
        const isDateAscending = sortOption === "tripDate-asc";
        return isDateAscending
          ? String(a.trip.startDate).localeCompare(String(b.trip.startDate))
          : String(b.trip.startDate).localeCompare(String(a.trip.startDate));
      } catch (error) {
        console.error('Error sorting trip groups:', error);
        return 0;
      }
    });
  }, [filteredAlbums, sortOption]);

  const toggleTripCollapse = (tripId: number) => {
    setCollapsedTrips((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(tripId)) {
        newSet.delete(tripId);
      } else {
        newSet.add(tripId);
      }
      return newSet;
    });
  };

  const handleAlbumClick = (album: AlbumWithTrip) => {
    navigate(`/trips/${album.trip.id}/albums/${album.id}`);
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTripId || !albumName.trim()) {
      toast.error("Select a trip and enter an album name");
      return;
    }

    try {
      const newAlbum = await photoService.createAlbum({
        tripId: selectedTripId,
        name: albumName,
        description: albumDescription || undefined,
      });

      toast.success("Album created");
      setAlbumName("");
      setAlbumDescription("");
      setSelectedTripId(null);
      setShowCreateForm(false);

      // Refresh albums cache before navigating to the new album
      void queryClient.invalidateQueries({ queryKey: queryKeys.albums.all });

      // Navigate to the new album
      navigate(`/trips/${selectedTripId}/albums/${newAlbum.id}`);
    } catch (err) {
      console.error("Failed to create album:", err);
      toast.error("Couldn't create album. Try again.");
    }
  };

  return (
    <div className="bg-cream dark:bg-navy-900 min-h-screen">
      <div className="max-w-[1600px] mx-auto px-4 py-4 sm:py-6">
        <LibraryBackLink />
        {/* Header */}
        <PageHeader
          className="[&_p]:tabular-nums"
          title="Photo albums"
          subtitle={
            isInitialLoading
              ? undefined
              : `${totalAlbums} ${totalAlbums === 1 ? "album" : "albums"} · ${totalPhotos.toLocaleString()} ${totalPhotos === 1 ? "photo" : "photos"} · ${tripCount} ${tripCount === 1 ? "trip" : "trips"}`
          }
          rightContent={
            <button
              type="button"
              onClick={() => setShowCreateForm(!showCreateForm)}
              className={
                showCreateForm
                  ? "btn-ghost-sm self-start sm:self-auto"
                  : "btn btn-primary btn-sm whitespace-nowrap self-start sm:self-auto"
              }
            >
              <Icon name={showCreateForm ? "close" : "add"} size={16} />
              {showCreateForm ? "Cancel" : "Create album"}
            </button>
          }
        />

        {/* Create Album Form */}
        {showCreateForm && (
          <div className="panel mb-4">
            <h2 className="font-display text-xl font-semibold text-charcoal dark:text-white mb-4">
              Create new album
            </h2>
            <form onSubmit={handleCreateAlbum} className="space-y-4">
              <div>
                <label
                  htmlFor="trip-select"
                  className="label"
                >
                  Select trip *
                </label>
                <select
                  id="trip-select"
                  value={selectedTripId || ""}
                  onChange={(e) =>
                    setSelectedTripId(
                      e.target.value ? parseInt(e.target.value) : null
                    )
                  }
                  className="input"
                  required
                >
                  <option value="">Choose a trip…</option>
                  {availableTrips.map((trip) => (
                    <option key={trip.id} value={trip.id}>
                      {trip.title}
                    </option>
                  ))}
                </select>
              </div>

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
                  placeholder="Summer adventures"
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
                  className="input resize-none"
                  placeholder="A collection of our best summer moments…"
                />
              </div>

              <div className="flex gap-3">
                <button type="submit" className="btn btn-primary btn-sm">
                  Create album
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setAlbumName("");
                    setAlbumDescription("");
                    setSelectedTripId(null);
                  }}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Search and Sort Bar */}
        <div className="panel-tight mb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate/60 dark:text-warm-gray/60" />
              <input
                type="text"
                placeholder="Search albums or trips…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search albums"
                className="input pl-10"
              />
            </div>

            {/* Sort Dropdown */}
            <select
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
              aria-label="Sort albums by"
              className="input w-auto cursor-pointer"
            >
              <option value="tripDate-desc">Newest trips first</option>
              <option value="tripDate-asc">Oldest trips first</option>
              <option value="name-asc">Album name A to Z</option>
              <option value="name-desc">Album name Z to A</option>
              <option value="photos-desc">Most photos</option>
              <option value="photos-asc">Fewest photos</option>
            </select>
          </div>

          {/* Tag Filter */}
          {allTags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {allTags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  aria-pressed={selectedTagIds.includes(tag.id)}
                  className={`focus-ring px-3 py-1.5 rounded-full text-sm font-medium transition-all border ${
                    selectedTagIds.includes(tag.id)
                      ? "ring-2 ring-offset-2 ring-primary-500 dark:ring-gold dark:ring-offset-navy-800 border-transparent"
                      : "border-transparent opacity-80 hover:opacity-100"
                  }`}
                  style={{
                    backgroundColor: tag.color,
                    color: tag.textColor,
                  }}
                >
                  {tag.name}
                </button>
              ))}
              {selectedTagIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTagIds([])}
                  className="chip"
                >
                  Clear tags
                </button>
              )}
            </div>
          )}
        </div>

        {/* Results Count */}
        {!isInitialLoading && searchQuery && (
          <div className="mb-4 text-sm tabular-nums text-slate dark:text-dusk-300">
            {filteredAlbums.length} {filteredAlbums.length === 1 ? "album matches" : "albums match"} “{searchQuery}”
          </div>
        )}

        {/* Content */}
        {isInitialLoading ? (
          <LoadingSpinner.FullPage message="Loading albums…" />
        ) : totalAlbums === 0 ? (
          <EmptyState
            icon={<EmptyIllustrations.NoPhotos />}
            message="No albums yet"
            subMessage="Group photos by place, day or theme."
            actionLabel="Create album"
            onAction={() => setShowCreateForm(true)}
          />
        ) : filteredAlbums.length === 0 ? (
          <div className="panel text-center py-10">
            <Icon name="search" size={40} className="mx-auto mb-3 text-slate dark:text-warm-gray/70" />
            <p className="font-display text-lg font-semibold text-charcoal dark:text-white mb-1">
              No albums match your search
            </p>
            <p className="text-slate dark:text-dusk-300 text-sm mb-4">
              Try a different search term.
            </p>
            <div className="flex gap-2 justify-center flex-wrap">
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="btn-ghost-sm"
              >
                Clear search
              </button>
              {selectedTagIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTagIds([])}
                  className="btn-ghost-sm"
                >
                  Clear tags
                </button>
              )}
              <Link to="/trips" className="btn-link-sm">
                Go to trips
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {albumsByTrip.map(({ trip, albums: tripAlbums }) => {
              const isCollapsed = collapsedTrips.has(trip.id);
              const tripPhotoCount = tripAlbums.reduce(
                (sum, a) => sum + (a._count?.photoAssignments || 0),
                0
              );

              return (
                <div
                  key={trip.id}
                  className="panel !p-0 overflow-hidden"
                >
                  {/* Trip Header */}
                  <button
                    type="button"
                    onClick={() => toggleTripCollapse(trip.id)}
                    {...{ "aria-expanded": !isCollapsed }}
                    aria-controls={`${tripSectionIdPrefix}-${trip.id}`}
                    className="focus-ring w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-cream dark:hover:bg-navy-700 transition-colors focus-visible:ring-inset"
                  >
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-gold/15 dark:text-gold">
                        <Icon name="flight" />
                      </div>
                      <div className="text-left min-w-0">
                        <h2 className="text-base sm:text-lg break-words [overflow-wrap:anywhere] font-semibold text-charcoal dark:text-white font-display">
                          {trip.title}
                        </h2>
                        <p className="text-xs tabular-nums text-slate dark:text-dusk-300">
                          {formatDateRange(trip.startDate, trip.endDate)} ·{" "}
                          {tripAlbums.length} album
                          {tripAlbums.length !== 1 ? "s" : ""} ·{" "}
                          {tripPhotoCount} photo
                          {tripPhotoCount !== 1 ? "s" : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 sm:gap-3 flex-shrink-0">
                      <Link
                        to={`/trips/${trip.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="btn-link-sm whitespace-nowrap"
                      >
                        View trip
                      </Link>
                      <Icon
                        name="expand"
                        className={`text-slate dark:text-warm-gray/70 transition-transform duration-200 ${
                          isCollapsed ? "" : "rotate-180"
                        }`}
                      />
                    </div>
                  </button>

                  {/* Albums Grid */}
                  {!isCollapsed && (
                    <div
                      id={`${tripSectionIdPrefix}-${trip.id}`}
                      className="px-4 pb-4"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-4">
                        {tripAlbums.map((album) => {
                          const coverUrl = coverPhotoUrls[album.id];
                          const photoCount =
                            album._count?.photoAssignments || 0;

                          return (
                            <div
                              key={album.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => handleAlbumClick(album)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleAlbumClick(album);
                                }
                              }}
                              className="group text-left focus:outline-none cursor-pointer"
                            >
                              {/* Album Cover */}
                              <div className="aspect-square rounded-xl overflow-hidden border border-gray-200 bg-cream dark:border-dusk-700 dark:bg-navy-900 group-hover:border-primary-300 dark:group-hover:border-dusk-500 group-focus-visible:ring-2 group-focus-visible:ring-primary-500/60 dark:group-focus-visible:ring-gold/60 transition-colors relative">
                                {coverUrl ? (
                                  <img
                                    src={coverUrl}
                                    alt={album.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : loadingCovers && album.coverPhoto ? (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <LoadingSpinner size="sm" />
                                  </div>
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-slate/30 dark:text-warm-gray/30">
                                    <Icon name="photo" size={48} />
                                  </div>
                                )}

                                {/* Hover Overlay */}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                                {/* Photo Count Badge */}
                                <div className="absolute bottom-2 right-2 px-2 py-1 bg-black/60 rounded-md text-white text-xs font-medium tabular-nums">
                                  {photoCount} photo
                                  {photoCount !== 1 ? "s" : ""}
                                </div>

                                {/* Link Button */}
                                <div
                                  role="presentation"
                                  className="absolute top-2 left-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <LinkButton
                                    tripId={album.trip.id}
                                    entityType="PHOTO_ALBUM"
                                    entityId={album.id}
                                    onUpdate={() => {
                                      void queryClient
                                        .invalidateQueries({ queryKey: queryKeys.albums.all })
                                        .then(() =>
                                          albumPagination.loadPage(albumPagination.currentPage)
                                        );
                                    }}
                                    size="sm"
                                  />
                                </div>
                              </div>

                              {/* Album Info */}
                              <div className="mt-2 px-1 h-12">
                                <h3 className="font-display text-base font-semibold text-charcoal dark:text-white truncate group-hover:text-primary-700 dark:group-hover:text-gold group-focus-visible:text-primary-700 dark:group-focus-visible:text-gold transition-colors">
                                  {album.name}
                                </h3>
                                <p className="text-sm text-slate dark:text-dusk-300 line-clamp-1 h-5">
                                  {album.description ? stripMarkdown(album.description) : "\u00A0"}
                                </p>
                              </div>
                              <span className="sr-only">
                                {album.name}, {photoCount} photo
                                {photoCount !== 1 ? "s" : ""}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination controls */}
            <div className="mt-6">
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
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
