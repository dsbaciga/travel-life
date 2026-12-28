import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import LibraryBackLink from "../components/LibraryBackLink";
import locationService from "../services/location.service";
import transportationService from "../services/transportation.service";
import { queryKeys } from "../lib/queryKeys";
import type { Location } from "../types/location";
import toast from "react-hot-toast";
import "leaflet/dist/leaflet.css";

// Import shared utilities
import "../utils/mapUtils"; // This import runs the leaflet icon setup

// Import reusable components
import LoadingSpinner from "../components/LoadingSpinner";
import EmptyState from "../components/EmptyState";
import { CloseIcon } from "../components/icons";
import PlacesVisitedMapContainer from "../components/PlacesVisitedMapContainer";
import Icon from "../components/ui/Icon";

const PLACES_STALE_TIME = 5 * 60 * 1000;

export default function PlacesVisitedPage() {
  const [searchParams] = useSearchParams();
  const [selectedLocation, setSelectedLocation] = useState<Location | null>(
    null
  );
  const [showAllTrips, setShowAllTrips] = useState(
    () => searchParams.get("scope") === "all"
  );
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

  const visitedQuery = useQuery({
    queryKey: queryKeys.placesVisited.locations(),
    queryFn: () => locationService.getAllVisitedLocations(),
    staleTime: PLACES_STALE_TIME,
  });

  const transportationQuery = useQuery({
    queryKey: queryKeys.placesVisited.transportation(),
    queryFn: () => transportationService.getAllTransportation(),
    staleTime: PLACES_STALE_TIME,
  });

  const visitedLocations = visitedQuery.data ?? [];
  const transportation = transportationQuery.data ?? [];
  const loading = visitedQuery.isLoading || transportationQuery.isLoading;

  // Lazily load favorites the first time the filter is enabled
  const favoritesQuery = useQuery({
    queryKey: queryKeys.placesVisited.favorites(),
    queryFn: () => locationService.getFavoriteLocations(),
    enabled: showFavoritesOnly,
    retry: false,
    staleTime: PLACES_STALE_TIME,
  });
  const favorites = favoritesQuery.data ?? null;
  const favoritesLoading = favoritesQuery.isFetching;

  // Completed-trips list came back empty: the all-trips list is the useful one.
  const needsAllTrips =
    showAllTrips || (!loading && visitedQuery.isSuccess && visitedLocations.length === 0);

  // Lazily load the all-trips list the first time it is needed
  const allLocationsQuery = useQuery({
    queryKey: queryKeys.placesVisited.allTrips(),
    queryFn: () => locationService.getAllTripLocations(),
    enabled: needsAllTrips,
    retry: false,
    staleTime: PLACES_STALE_TIME,
  });
  const allLocations = allLocationsQuery.data ?? null;
  const allLoading = allLocationsQuery.isFetching;

  // Surface load errors via toast and revert failed lazy toggles
  const shownVisitedErrorRef = useRef(false);
  useEffect(() => {
    const hasError = visitedQuery.isError || transportationQuery.isError;
    if (hasError && !shownVisitedErrorRef.current) {
      shownVisitedErrorRef.current = true;
      toast.error("Couldn't load visited places. Try again.");
    } else if (!hasError) {
      shownVisitedErrorRef.current = false;
    }
  }, [visitedQuery.isError, transportationQuery.isError]);

  const lastFavoritesErrorRef = useRef(favoritesQuery.errorUpdatedAt);
  useEffect(() => {
    if (
      favoritesQuery.isError &&
      !favoritesQuery.isFetching &&
      favoritesQuery.errorUpdatedAt > lastFavoritesErrorRef.current
    ) {
      lastFavoritesErrorRef.current = favoritesQuery.errorUpdatedAt;
      toast.error("Couldn't load favorite places. Try again.");
      setShowFavoritesOnly(false);
    }
  }, [favoritesQuery.isError, favoritesQuery.isFetching, favoritesQuery.errorUpdatedAt]);

  const lastAllErrorRef = useRef(allLocationsQuery.errorUpdatedAt);
  useEffect(() => {
    if (
      allLocationsQuery.isError &&
      !allLocationsQuery.isFetching &&
      allLocationsQuery.errorUpdatedAt > lastAllErrorRef.current
    ) {
      lastAllErrorRef.current = allLocationsQuery.errorUpdatedAt;
      toast.error("Couldn't load places from all trips. Try again.");
      setShowAllTrips(false);
    }
  }, [allLocationsQuery.isError, allLocationsQuery.isFetching, allLocationsQuery.errorUpdatedAt]);

  // No completed-trip places yet but places on other trips: default to showing
  // all trips once, so the map is immediately useful.
  const defaultedToAllRef = useRef(false);
  useEffect(() => {
    if (defaultedToAllRef.current || loading || allLocations === null) return;
    defaultedToAllRef.current = true;
    if (visitedLocations.length === 0 && allLocations.length > 0) {
      setShowAllTrips(true);
    }
  }, [loading, allLocations, visitedLocations.length]);

  const allTripsActive = showAllTrips && !showFavoritesOnly;
  const baseLocations = showAllTrips ? (allLocations ?? []) : visitedLocations;

  // When filtering to favorites, only locations with coordinates can be mapped
  const displayedLocations = showFavoritesOnly
    ? (favorites ?? []).filter(
        (loc) => loc.latitude != null && loc.longitude != null
      )
    : baseLocations;

  if (loading) {
    return (
      <div className="max-w-[1600px] mx-auto px-4 py-8">
        <LoadingSpinner.FullPage message="Loading your visited places…" />
      </div>
    );
  }

  return (
    // The page sits inside <main>, which is already inset by the top navbar and
    // (on mobile) the bottom nav. A full 100vh here pushed the bottom of the
    // map underneath both, so the height subtracts that chrome per breakpoint:
    // 4rem+4.25rem(+ safe area) mobile, 5rem+4.25rem at sm, 5rem+0 from md where
    // the bottom nav is hidden.
    <div className="h-[calc(100vh-8.25rem)] h-[calc(100dvh-8.25rem-env(safe-area-inset-bottom))] sm:h-[calc(100vh-9.25rem)] sm:h-[calc(100dvh-9.25rem-env(safe-area-inset-bottom))] md:h-[calc(100vh-5rem)] md:h-[calc(100dvh-5rem)] flex flex-col">
      {/* Header — compact on mobile so the map keeps the screen */}
      <div className="bg-white dark:bg-navy-800 border-b border-gray-200 dark:border-dusk-700 px-4 py-2 md:py-4">
        <div className="max-w-[1600px] mx-auto">
          {/* Small and tight here: this header is kept short so the map keeps the screen. */}
          <LibraryBackLink className="text-sm !mb-0 md:!mb-1" />
          <div className="flex justify-between items-center gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight leading-tight text-charcoal dark:text-warm-gray truncate">
                Places
              </h1>
              <p className="text-sm md:text-base text-slate dark:text-dusk-400 md:mt-1 truncate tabular-nums">
                {displayedLocations.length}{" "}
                {displayedLocations.length === 1 ? "place" : "places"}{" "}
                {showFavoritesOnly
                  ? "marked as favorites"
                  : showAllTrips
                    ? "across all trips"
                    : "from completed trips"}
              </p>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 flex-none">
              <button
                type="button"
                onClick={() => {
                  if (allLocationsQuery.isError) {
                    void allLocationsQuery.refetch();
                  }
                  if (showFavoritesOnly) {
                    // Favorites hide the chip's state, so it reads as off: turn it on.
                    setShowFavoritesOnly(false);
                    setShowAllTrips(true);
                  } else {
                    setShowAllTrips((prev) => !prev);
                  }
                }}
                aria-pressed={allTripsActive}
                aria-label="All trips"
                title={
                  allTripsActive
                    ? "Show only places from completed trips"
                    : "Show places from every trip"
                }
                className={`chip min-h-[44px] sm:min-h-[36px] text-sm ${allTripsActive ? "chip-active" : ""}`}
              >
                <Icon name="trip" size={16} />
                <span className="hidden sm:inline">
                  {allLoading && showAllTrips ? "Loading…" : "All trips"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowFavoritesOnly((prev) => !prev)}
                aria-pressed={showFavoritesOnly}
                title={
                  showFavoritesOnly
                    ? "Show all visited places"
                    : "Show only favorite places"
                }
                className={`chip min-h-[44px] sm:min-h-[36px] text-sm ${showFavoritesOnly ? "chip-active" : ""}`}
              >
                <Icon name={showFavoritesOnly ? "starFilled" : "star"} size={16} />
                <span className="hidden sm:inline">
                  {favoritesLoading ? "Loading…" : "Favorites"}
                </span>
              </button>
              <div className="hidden md:block text-sm text-slate dark:text-dusk-400">
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-3 bg-primary-500 dark:bg-gold rounded-full"></span>
                  Click markers to view details
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Map and Sidebar */}
      <div className="flex-1 flex overflow-hidden">
        {/* Map */}
        <div className="flex-1 relative z-0">
          {showFavoritesOnly && !favoritesLoading && displayedLocations.length === 0 ? (
            <div className="h-full flex items-center justify-center bg-cream dark:bg-navy-900 px-4">
              <EmptyState
                icon="star"
                message="No favorite places yet"
                subMessage="Star a place on one of your trips and it shows up here."
              />
            </div>
          ) : (
            <>
              <PlacesVisitedMapContainer
                locations={displayedLocations}
                transportation={
                  showFavoritesOnly || displayedLocations.length === 0 ? [] : transportation
                }
              />
              {displayedLocations.length === 0 && !allLoading && (
                <div className="pointer-events-auto absolute inset-x-4 bottom-6 z-[400] mx-auto w-fit max-w-sm rounded-xl bg-white/95 dark:bg-navy-800/95 border border-gray-200 dark:border-dusk-700 px-4 py-3 text-center">
                  <p className="text-sm text-charcoal dark:text-white font-medium">
                    No places mapped yet
                  </p>
                  <p className="mt-0.5 text-xs text-slate dark:text-dusk-400">
                    Places you add to trips will appear here.
                  </p>
                  <Link
                    to="/trips"
                    className="mt-2 inline-block text-sm font-medium text-primary-700 dark:text-gold hover:underline"
                  >
                    Go to trips
                  </Link>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sidebar - Selected Location Details */}
        {selectedLocation && (
          <div className="w-80 bg-white dark:bg-navy-800 border-l border-gray-200 dark:border-dusk-700 overflow-y-auto p-6">
            <div className="flex justify-between items-start mb-4">
              <h2 className="font-display text-xl font-bold text-charcoal dark:text-warm-gray">
                Place details
              </h2>
              <button
                onClick={() => setSelectedLocation(null)}
                className="focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-dusk-200"
                aria-label="Close place details"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="font-display font-semibold text-xl text-charcoal dark:text-warm-gray mb-1">
                  {selectedLocation.name}
                </h3>
                {selectedLocation.category && (
                  <p className="text-sm text-slate dark:text-dusk-400">
                    {selectedLocation.category.icon}{" "}
                    {selectedLocation.category.name}
                  </p>
                )}
              </div>

              {selectedLocation.address && (
                <div>
                  <h4 className="eyebrow text-slate dark:text-dusk-400 mb-1">
                    Address
                  </h4>
                  <p className="text-sm text-slate dark:text-dusk-400">
                    {selectedLocation.address}
                  </p>
                </div>
              )}

              {selectedLocation.notes && (
                <div>
                  <h4 className="eyebrow text-slate dark:text-dusk-400 mb-1">
                    Notes
                  </h4>
                  <p className="text-sm text-slate dark:text-dusk-400 whitespace-pre-wrap">
                    {selectedLocation.notes}
                  </p>
                </div>
              )}

              {selectedLocation.latitude && selectedLocation.longitude && (
                <div>
                  <h4 className="eyebrow text-slate dark:text-dusk-400 mb-1">
                    Coordinates
                  </h4>
                  <p className="text-sm text-slate dark:text-dusk-400 tabular-nums">
                    {Number(selectedLocation.latitude).toFixed(6)},{" "}
                    {Number(selectedLocation.longitude).toFixed(6)}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}