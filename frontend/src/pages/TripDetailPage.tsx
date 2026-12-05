import { useState, useEffect, useRef, useCallback, Suspense, lazy } from "react";
import {
  useParams,
  useNavigate,
  useLocation,
  useSearchParams,
} from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import userService from "../services/user.service";
import checklistService from "../services/checklist.service";
import TripSeriesNav from "../components/TripSeriesNav";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import type { Photo } from "../types/photo";
import LoadingSpinner from "../components/LoadingSpinner";
import ErrorBoundary from "../components/ErrorBoundary";
import FloatingTripHeader from "../components/FloatingTripHeader";
import { useTripPhotosWorkspace } from "../hooks/useTripPhotosWorkspace";
import { useScrollToHighlight } from "../hooks/useScrollToHighlight";
import { useRecordTripView } from "../hooks/useRecordTripView";
import Breadcrumbs from "../components/Breadcrumbs";
import { useClearPosition } from "../store/scrollStore";
import { emergencyCardQueryKey } from "../hooks/useEmergencyCard";
import TabGroup from "../components/TabGroup";
import { legacyTabRedirect } from "../utils/legacyTabRedirect";
import { Skeleton } from "../components/Skeleton";
import DuplicateTripModal from "../components/trip-detail/DuplicateTripModal";
import ShareTripModal from "../components/trip-detail/ShareTripModal";
import TripHeroHeader from "../components/trip-detail/TripHeroHeader";
import TripCompactHeader from "../components/trip-detail/TripCompactHeader";
import TripPhotosTab from "../components/trip-detail/TripPhotosTab";
import {
  type TabId,
  toTabId,
  useTripTabGroups,
} from "../components/trip-detail/tripDetailTabs";
import { useTripDetailQueries } from "../components/trip-detail/useTripDetailQueries";
import { CITY_ITEM_TABS } from "../utils/tripCities";
import { invalidateTripItems } from "../lib/invalidateTripItems";

// Lazy-loaded heavy tab components (only loaded when their tab is active)
const PhotosMapView = lazy(() => import("../components/PhotosMapView"));
const Timeline = lazy(() => import("../components/Timeline"));
const TripMap = lazy(() => import("../components/TripMap"));
const RoutePlanner = lazy(() => import("../components/route-planner/RoutePlanner"));
const PhotoTimeline = lazy(() => import("../components/PhotoTimeline"));
const PhotoMapLightbox = lazy(() => import("../components/trip-detail/PhotoMapLightbox"));
const ActivityManager = lazy(() => import("../components/ActivityManager"));
const UnscheduledItems = lazy(() => import("../components/UnscheduledItems"));
const TransportationManager = lazy(() => import("../components/TransportationManager"));
const LodgingManager = lazy(() => import("../components/LodgingManager"));
const JournalManager = lazy(() => import("../components/JournalManager"));
const CompanionManager = lazy(() => import("../components/CompanionManager"));
const TripCitiesView = lazy(() => import("../components/cities/TripCitiesView"));
const BudgetManager = lazy(() => import("../components/BudgetManager"));
const DeadlinesManager = lazy(() => import("../components/DeadlinesManager"));
const FoodLogManager = lazy(() => import("../components/FoodLogManager"));
const SavedLinksManager = lazy(() => import("../components/SavedLinksManager"));
const CustomItemsManager = lazy(() => import("../components/CustomItemsManager"));
const EmergencyCard = lazy(() => import("../components/EmergencyCard"));
const LocalNormsCard = lazy(() => import("../components/LocalNormsCard"));
const TagsModal = lazy(() => import("../components/TagsModal"));
const TripDashboard = lazy(() => import("../components/trip-dashboard/TripDashboard"));
const TripChronicleView = lazy(() => import("../components/chronicle/TripChronicleView"));

export default function TripDetailPage() {
  const { id } = useParams();
  const tripId = parseInt(id ?? "");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const clearTripsPageState = useClearPosition();

  const [userTimezone, setUserTimezone] = useState<string>("");

  const [mapLightboxPhoto, setMapLightboxPhoto] = useState<Photo | null>(null);

  // `?day=YYYY-MM-DD`: the Chronicle's selected day.
  const rawDayParam = searchParams.get("day");
  const dayParam =
    rawDayParam != null && /^\d{4}-\d{2}-\d{2}$/.test(rawDayParam) ? rawDayParam : null;
  // Unreachable: the tab views are no longer linked to, and `?tab=` links are redirected below.
  // This state and the tab branch of the JSX go in the next step.
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");

  // An old `?tab=` link (or the `#locations` hash) becomes the Chronicle's own params before the page
  // decides what to show, so nothing renders for the old URL. The hash is cleared with it, or the
  // redirect would run again.
  const { hash } = useLocation();
  const legacyRedirect = legacyTabRedirect(searchParams, hash);
  const legacyRedirectSearch = legacyRedirect?.toString() ?? null;
  useEffect(() => {
    if (legacyRedirectSearch === null) return;
    navigate({ search: legacyRedirectSearch, hash: "" }, { replace: true });
  }, [legacyRedirectSearch, navigate]);

  // Redirect to trips list if the URL param is not a valid numeric ID
  useEffect(() => {
    if (isNaN(tripId)) navigate("/trips", { replace: true });
  }, [tripId, navigate]);

  // Enable scroll-to-highlight for entity link navigation
  useScrollToHighlight({ scrollDelay: 300 });

  // Unreachable: nothing links to the tab views any more, so the page is always the Chronicle.
  // Removed in the next step, with the tab branch it guards.
  const isLegacyOverride = false as boolean;
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  const {
    trip,
    isTripLoading,
    locations,
    activitiesData,
    isActivitiesLoading,
    transportationData,
    isTransportationLoading,
    lodgingData,
    isLodgingLoading,
    journalData,
    isJournalLoading,
    tags,
    checklists,
    companionsData,
    areCompanionsLoading,
    albums,
    areAlbumsLoading,
    unsortedPhotosCount,
    totalPhotosCount,
    budgetData,
    activitiesCount,
    transportationCount,
    lodgingCount,
    savedLinksCount,
    customItemsCount,
    unscheduledCount,
    journalCount,
    companionsCount,
  } = useTripDetailQueries(tripId);

  // Ref for floating header observation
  const tripHeaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    userService
      .getMe()
      .then((user) => {
        if (!cancelled) setUserTimezone(user.timezone || "");
      })
      .catch(() => {
        if (!cancelled) console.error("Failed to load user timezone");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Unreachable with the tab branch: switches the tab. The URL no longer carries the tab.
  const changeTab = useCallback(
    (tab: TabId, options?: { scrollToDate?: string }) => {
      setActiveTab(tab);
      // Only the Timeline can open at a day; the day is the shared `day` param.
      if (tab === "timeline" && options?.scrollToDate) {
        const day = options.scrollToDate;
        setSearchParams(
          (current) => {
            const next = new URLSearchParams(current);
            next.set("day", day);
            return next;
          },
          { replace: true }
        );
      }
    },
    [setSearchParams]
  );

  const tabGroups = useTripTabGroups({
    activitiesCount,
    transportationCount,
    lodgingCount,
    savedLinksCount,
    customItemsCount,
    unscheduledCount,
    totalPhotosCount,
    journalCount,
    companionsCount,
  });

  // Photos load only on a tab that displays them (dashboard or photos); the Immich ids only on Photos
  const {
    selectedAlbumId,
    setSelectedAlbumId,
    filteredPhotos,
    photosPagination,
    unsortedPagination,
    albumPhotosPagination,
    handlePhotoSortChange,
    sortBy: photoSortBy,
    sortOrder: photoSortOrder,
    existingImmichAssetIds,
    refreshImmichAssetIds,
    openPhotoId,
    handleOpenPhotoHandled,
  } = useTripPhotosWorkspace({
    tripId: trip?.id,
    // Only the unreachable tab branch reads these; the Chronicle's Photos view loads its own.
    enabled: isLegacyOverride && Boolean(trip?.id) && (activeTab === "dashboard" || activeTab === "photos"),
    loadImmichAssetIds: isLegacyOverride && Boolean(tripId) && !isNaN(tripId) && activeTab === "photos",
  });

  const handleToggleChecklistItem = async (
    _checklistId: number,
    itemId: number,
    completed: boolean
  ) => {
    try {
      await checklistService.updateChecklistItem(itemId, {
        isChecked: completed,
      });
      queryClient.invalidateQueries({ queryKey: ["checklists", tripId] });
    } catch (error) {
      console.error("Failed to update checklist item:", error);
      toast.error("Couldn't update checklist item. Try again.");
    }
  };

  const handleNavigateToEntity = (entityType: string, entityId: string) => {
    const tabMap: Record<string, TabId> = {
      activity: "activities",
      transportation: "transportation",
      lodging: "lodging",
      location: "places",
      photo: "photos",
      journal: "journal",
    };
    const targetTab = tabMap[entityType];
    if (targetTab) {
      changeTab(targetTab);
      // Wait for tab change then scroll to entity
      setTimeout(() => {
        const element = document.querySelector(
          `[data-entity-id="${entityType}-${entityId}"]`
        );
        if (element) {
          const prefersReducedMotion = window.matchMedia(
            "(prefers-reduced-motion: reduce)"
          ).matches;
          element.scrollIntoView({
            behavior: prefersReducedMotion ? "auto" : "smooth",
            block: "center",
          });
          element.classList.add("scroll-highlight");
          setTimeout(() => element.classList.remove("scroll-highlight"), 2000);
        }
      }, 100);
    }
  };

  useRecordTripView(tripId, trip?.title, !!trip);

  useEffect(() => {
    if (trip) {
      document.title = `${trip.title} — Travel Life`;
    } else {
      document.title = 'Travel Life';
    }
    return () => {
      document.title = 'Travel Life';
    };
  }, [trip]);

  if (isTripLoading || legacyRedirectSearch !== null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-navy-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-dusk-400">
            Loading trip…
          </p>
        </div>
      </div>
    );
  }

  if (!trip) {
    return <div className="text-gray-900 dark:text-white">Trip not found</div>;
  }

  return (
    <div className="bg-cream dark:bg-navy-900 min-h-screen">
      {/* Floating Trip Header - appears when main header scrolls out */}
      <FloatingTripHeader trip={trip} observeRef={tripHeaderRef} />

      {/* Main Content */}
      {/* The app shell already renders the page's <main>. */}
      <div className={`max-w-[1600px] mx-auto px-4 sm:px-6 ${isLegacyOverride ? "py-8" : "py-3 sm:py-6"}`}>
        <Breadcrumbs
          className={`max-sm:[&_a]:inline-flex max-sm:[&_a]:min-h-[44px] max-sm:[&_a]:items-center ${isLegacyOverride ? "" : "!mb-1 sm:!mb-3"}`}
          items={[
            {
              label: "Trips",
              href: "/trips",
              onClick: () => clearTripsPageState("trips-page"),
            },
            { label: trip.title },
          ]}
        />

        {/* Trip Header: compact for the Chronicle, full hero (with the cover photo) for a full-editor visit */}
        {!isLegacyOverride ? (
          <TripCompactHeader
            trip={trip}
            tags={tags}
            checklists={checklists}
            userTimezone={userTimezone}
            headerRef={tripHeaderRef}
            onManageTags={() => setShowTagsModal(true)}
            onShare={() => setShowShareModal(true)}
            onDuplicate={() => setShowDuplicateDialog(true)}
          />
        ) : (
          <TripHeroHeader
            trip={trip}
            tags={tags}
            checklists={checklists}
            userTimezone={userTimezone}
            headerRef={tripHeaderRef}
            onManageTags={() => setShowTagsModal(true)}
            onShare={() => setShowShareModal(true)}
            onDuplicate={() => setShowDuplicateDialog(true)}
          />
        )}

        {/* Trip Series Navigation */}
        {trip.series && (
          <TripSeriesNav
            tripId={trip.id}
            seriesId={trip.series.id}
            seriesName={trip.series.name}
          />
        )}

        {!isLegacyOverride ? (
          <ErrorBoundary>
            <Suspense fallback={<LoadingSpinner.FullPage message="Loading chronicle…" />}>
              <TripChronicleView
                trip={trip}
                activities={activitiesData ?? []}
                transportation={transportationData ?? []}
                lodging={lodgingData ?? []}
                locations={locations ?? []}
                journalEntries={journalData ?? []}
                checklists={checklists ?? []}
                companions={companionsData ?? []}
                totalPhotosCount={totalPhotosCount}
                budgetData={budgetData}
                onToggleChecklistItem={handleToggleChecklistItem}
                onShare={() => setShowShareModal(true)}
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
        /* Unreachable: removed in the next step. The tab views, one at a time */
        <>
            {/* Tab strip */}
            <TabGroup
              id="trip-tabs"
              tabs={tabGroups}
              activeTab={activeTab}
              onTabChange={(tabId) => {
                const target = toTabId(tabId);
                if (target) changeTab(target);
              }}
              className="mb-6 sticky top-[65px] sm:top-32 [@media(max-height:600px)]:static bg-cream dark:bg-navy-900 z-20"
            />

            {/* Tab Content with smooth transitions */}
            <div className="transition-opacity duration-300 ease-in-out">
              {/* Dashboard Tab */}
              {activeTab === "dashboard" && (
                <div className="animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading dashboard…" />
                      }
                    >
                      <TripDashboard
                        trip={trip}
                        activities={activitiesData || []}
                        transportation={transportationData || []}
                        lodging={lodgingData || []}
                        locations={locations}
                        journalEntries={journalData || []}
                        photos={photosPagination.items}
                        photosCount={totalPhotosCount}
                        checklists={checklists}
                        companions={companionsData || []}
                        onNavigateToTab={(tab, options) => {
                          if (tab === "duplicate") {
                            setShowDuplicateDialog(true);
                            return;
                          }
                          const target = toTabId(tab);
                          if (target) changeTab(target, options);
                        }}
                        onToggleChecklistItem={handleToggleChecklistItem}
                        onNavigateToEntity={handleNavigateToEntity}
                        budgetData={budgetData}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Timeline Tab */}
              {activeTab === "timeline" && (
                <div className="space-y-6 animate-fadeIn">
                  <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6">
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
                      Timeline
                    </h2>
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading timeline…" />
                        }
                      >
                        <Timeline
                          tripId={tripId}
                          tripTitle={trip.title}
                          tripTimezone={trip.timezone || undefined}
                          userTimezone={userTimezone || undefined}
                          tripStartDate={trip.startDate || undefined}
                          tripEndDate={trip.endDate || undefined}
                          tripStatus={trip.status || undefined}
                          tripType={trip.tripType || undefined}
                          tripTypeEmoji={trip.tripTypeEmoji || undefined}
                          scrollToDay={dayParam}
                          onNavigateToTab={(tab) => {
                            const target = toTabId(tab);
                            if (target) changeTab(target);
                          }}
                          onRefresh={() =>
                            invalidateTripItems(queryClient, tripId)
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  </div>
                </div>
              )}

              {/* Trip Map Tab */}
              {activeTab === "trip-map" && (
                <div className="space-y-6 animate-fadeIn">
                  <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6">
                    <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
                      Trip map
                    </h2>
                    {isTransportationLoading ? (
                      <Skeleton className="h-96" />
                    ) : (
                      <ErrorBoundary>
                        <Suspense
                          fallback={
                            <LoadingSpinner.FullPage message="Loading map…" />
                          }
                        >
                          <TripMap
                            transportations={transportationData || []}
                            height="600px"
                          />
                        </Suspense>
                      </ErrorBoundary>
                    )}
                  </div>
                </div>
              )}

              {/* Route Planner Tab: multi-city stops as a draggable list beside a map */}
              {activeTab === "route-planner" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-4 sm:p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading route planner…" />
                      }
                    >
                      <RoutePlanner
                        tripId={trip.id}
                        tripStartDate={trip.startDate}
                        tripEndDate={trip.endDate}
                        locations={locations}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Places Tab: places grouped by city, with the items at each */}
              {activeTab === "places" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-4 sm:p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading places…" />
                      }
                    >
                      <TripCitiesView
                        tripId={trip.id}
                        tripTimezone={trip.timezone}
                        useUrlParams
                        onOpenPhotos={() => changeTab("photos")}
                        onOpenItem={({ type }) => {
                          const tab = CITY_ITEM_TABS[type];
                          setActiveTab(tab);
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Photos Tab */}
              {activeTab === "photos" && (
                <ErrorBoundary>
                  <Suspense
                    fallback={
                      <LoadingSpinner.FullPage message="Loading photos…" />
                    }
                  >
                    <TripPhotosTab
                      trip={trip}
                      albums={albums}
                      areAlbumsLoading={areAlbumsLoading}
                      totalPhotosCount={totalPhotosCount}
                      unsortedPhotosCount={unsortedPhotosCount}
                      selectedAlbumId={selectedAlbumId}
                      onSelectAlbum={setSelectedAlbumId}
                      filteredPhotos={filteredPhotos}
                      photosPagination={photosPagination}
                      unsortedPagination={unsortedPagination}
                      albumPhotosPagination={albumPhotosPagination}
                      onPhotoSortChange={handlePhotoSortChange}
                      initialSortBy={photoSortBy}
                      initialSortOrder={photoSortOrder}
                      existingImmichAssetIds={existingImmichAssetIds}
                      onRefreshImmichAssetIds={refreshImmichAssetIds}
                      confirm={confirm}
                      openPhotoId={openPhotoId}
                      onOpenPhotoHandled={handleOpenPhotoHandled}
                    />
                  </Suspense>
                </ErrorBoundary>
              )}

              {/* Photo Map Tab */}
              {activeTab === "photo-map" && (
                <div className="panel animate-fadeIn">
                  <h2 className="font-display mb-4 text-xl font-semibold text-charcoal dark:text-white">
                    Photo map
                  </h2>
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading photo map…" />
                      }
                    >
                      <PhotosMapView
                        tripId={trip.id}
                        fetchAllPhotos
                        onPhotoClick={setMapLightboxPhoto}
                      />
                      <PhotoMapLightbox
                        tripId={trip.id}
                        photo={mapLightboxPhoto}
                        onPhotoChange={setMapLightboxPhoto}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Photo Timeline Tab */}
              {activeTab === "photo-timeline" && (
                <div className="panel animate-fadeIn">
                  <h2 className="font-display mb-4 text-xl font-semibold text-charcoal dark:text-white">
                    Photo timeline
                  </h2>
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading photo timeline…" />
                      }
                    >
                      <PhotoTimeline
                        tripId={trip.id}
                        tripTimezone={trip.timezone || undefined}
                        tripStartDate={trip.startDate || undefined}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Activities Tab */}
              {activeTab === "activities" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  {isActivitiesLoading ? (
                    <Skeleton />
                  ) : (
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading activities…" />
                        }
                      >
                        <ActivityManager
                          tripId={trip.id}
                          tripTimezone={trip.timezone}
                          tripStartDate={trip.startDate}
                          onUpdate={() =>
                            queryClient.invalidateQueries({
                              queryKey: ["activities", tripId],
                            })
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              )}

              {/* Unscheduled Tab */}
              {activeTab === "unscheduled" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  {isActivitiesLoading ||
                  isTransportationLoading ||
                  isLodgingLoading ? (
                    <Skeleton />
                  ) : (
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading unscheduled items…" />
                        }
                      >
                        <UnscheduledItems
                          tripId={trip.id}
                          tripTimezone={trip.timezone}
                          tripStartDate={trip.startDate}
                          onUpdate={() =>
                            invalidateTripItems(queryClient, tripId)
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              )}

              {/* Transportation Tab */}
              {activeTab === "transportation" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  {isTransportationLoading ? (
                    <Skeleton />
                  ) : (
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading transport…" />
                        }
                      >
                        <TransportationManager
                          tripId={trip.id}
                          tripTimezone={trip.timezone}
                          tripStartDate={trip.startDate}
                          onUpdate={() =>
                            queryClient.invalidateQueries({
                              queryKey: ["transportation", tripId],
                            })
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              )}

              {/* Lodging Tab */}
              {activeTab === "lodging" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  {isLodgingLoading ? (
                    <Skeleton />
                  ) : (
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading stays…" />
                        }
                      >
                        <LodgingManager
                          tripId={trip.id}
                          tripTimezone={trip.timezone}
                          tripStartDate={trip.startDate}
                          onUpdate={() =>
                            queryClient.invalidateQueries({
                              queryKey: ["lodging", tripId],
                            })
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              )}

              {/* Budget Tab */}
              {activeTab === "budget" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading budget…" />
                      }
                    >
                      <BudgetManager
                        tripId={trip.id}
                        budget={trip.budget ?? null}
                        budgetCurrency={trip.budgetCurrency ?? null}
                        onUpdate={() => {
                          queryClient.invalidateQueries({
                            queryKey: ["trip", tripId],
                          });
                          queryClient.invalidateQueries({
                            queryKey: ["budget-summary", tripId],
                          });
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Food Log Tab */}
              {activeTab === "food-log" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading food log…" />
                      }
                    >
                      <FoodLogManager
                        tripId={trip.id}
                        tripStartDate={trip.startDate || undefined}
                        tripEndDate={trip.endDate || undefined}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Deadlines Tab */}
              {activeTab === "deadlines" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading deadlines…" />
                      }
                    >
                      <DeadlinesManager
                        tripId={trip.id}
                        tripTimezone={trip.timezone}
                        onUpdate={() => {
                          queryClient.invalidateQueries({
                            queryKey: ["trip", tripId],
                          });
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Links Tab */}
              {activeTab === "links" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading links…" />
                      }
                    >
                      <SavedLinksManager
                        tripId={trip.id}
                        onUpdate={() => {
                          queryClient.invalidateQueries({
                            queryKey: ["savedLinks", tripId],
                          });
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Custom Items Tab */}
              {activeTab === "custom" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading custom items…" />
                      }
                    >
                      <CustomItemsManager
                        tripId={trip.id}
                        tripTimezone={trip.timezone}
                        editId={null}
                        onUpdate={() => {
                          queryClient.invalidateQueries({
                            queryKey: ["customItems", tripId],
                          });
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Journal Tab */}
              {activeTab === "journal" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  {isJournalLoading ? (
                    <Skeleton />
                  ) : (
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading journal…" />
                        }
                      >
                        <JournalManager
                          tripId={trip.id}
                          tripStartDate={trip.startDate}
                          tripEndDate={trip.endDate}
                          onUpdate={() =>
                            queryClient.invalidateQueries({
                              queryKey: ["journal", tripId],
                            })
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              )}

              {/* Companions Tab */}
              {activeTab === "companions" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  {areCompanionsLoading ? (
                    <Skeleton />
                  ) : (
                    <ErrorBoundary>
                      <Suspense
                        fallback={
                          <LoadingSpinner.FullPage message="Loading companions…" />
                        }
                      >
                        <CompanionManager
                          tripId={trip.id}
                          onUpdate={() =>
                            queryClient.invalidateQueries({
                              queryKey: ["companions", tripId],
                            })
                          }
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>
              )}

              {/* Emergency Card Tab */}
              {activeTab === "emergency" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading emergency card…" />
                      }
                    >
                      <EmergencyCard
                        tripId={trip.id}
                        onUpdate={() =>
                          queryClient.invalidateQueries({
                            queryKey: emergencyCardQueryKey(trip.id),
                          })
                        }
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}

              {/* Local Norms Tab */}
              {activeTab === "local-norms" && (
                <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-lg border border-primary-100 dark:border-gold/20 p-6 animate-fadeIn">
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <LoadingSpinner.FullPage message="Loading local norms…" />
                      }
                    >
                      <LocalNormsCard
                        tripId={trip.id}
                        locations={locations}
                        countryCode={trip.countryCode}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              )}
            </div>
        </>
        )}
      </div>

      {/* Tags Modal */}
      {showTagsModal && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <TagsModal
              tripId={trip.id}
              onClose={() => setShowTagsModal(false)}
              onTagsUpdated={() => {
                queryClient.invalidateQueries({ queryKey: ["tags", tripId] });
                queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
                queryClient.invalidateQueries({ queryKey: ["trips"] });
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Share / Collaborators Modal */}
      <ShareTripModal
        isOpen={showShareModal}
        tripId={trip.id}
        tripTitle={trip.title}
        onClose={() => setShowShareModal(false)}
      />

      {/* Duplicate Trip Dialog */}
      <DuplicateTripModal
        isOpen={showDuplicateDialog}
        tripId={trip.id}
        tripTitle={trip.title}
        onClose={() => setShowDuplicateDialog(false)}
        onDuplicated={(newTripId) => navigate(`/trips/${newTripId}`)}
      />

      <ConfirmDialogComponent />
    </div>
  );
}
