import { useState, useEffect, useRef, Suspense, lazy } from "react";
import { useParams, useNavigate, useLocation, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useCurrentUser } from "../hooks/useCurrentUser";
import checklistService from "../services/checklist.service";
import { queryKeys } from "../lib/queryKeys";
import TripSeriesNav from "../components/TripSeriesNav";
import LoadingSpinner from "../components/LoadingSpinner";
import EmptyState from "../components/EmptyState";
import { Skeleton, SkeletonText, SkeletonTitle } from "../components/Skeleton";
import ErrorBoundary from "../components/ErrorBoundary";
import FloatingTripHeader from "../components/FloatingTripHeader";
import { useRecordTripView } from "../hooks/useRecordTripView";
import Breadcrumbs from "../components/Breadcrumbs";
import { useClearPosition } from "../store/scrollStore";
import { legacyTabRedirect } from "../utils/legacyTabRedirect";
import DuplicateTripModal from "../components/trip-detail/DuplicateTripModal";
import ShareTripModal from "../components/trip-detail/ShareTripModal";
import TripCompactHeader from "../components/trip-detail/TripCompactHeader";
import { useTripDetailQueries } from "../components/trip-detail/useTripDetailQueries";

const TagsModal = lazy(() => import("../components/TagsModal"));
const TripChronicleView = lazy(() => import("../components/chronicle/TripChronicleView"));

export default function TripDetailPage() {
  const { id } = useParams();
  const tripId = parseInt(id ?? "");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const clearTripsPageState = useClearPosition();

  const { data: currentUser } = useCurrentUser();
  const userTimezone = currentUser?.timezone || "";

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

  const [showTagsModal, setShowTagsModal] = useState(false);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  // `?share=1` (from the trip edit form) opens Share trip straight away.
  const [showShareModal, setShowShareModal] = useState(searchParams.get("share") === "1");

  const {
    trip,
    isTripLoading,
    locations,
    activitiesData,
    transportationData,
    lodgingData,
    journalData,
    tags,
    checklists,
    companionsData,
    totalPhotosCount,
    budgetData,
  } = useTripDetailQueries(tripId);

  // Ref for floating header observation
  const tripHeaderRef = useRef<HTMLDivElement>(null);

  const handleToggleChecklistItem = async (
    checklistId: number,
    itemId: number,
    completed: boolean
  ) => {
    try {
      await checklistService.updateChecklistItem(itemId, {
        isChecked: completed,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.checklists.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.checklists.detail(checklistId) });
    } catch (error) {
      console.error("Failed to update checklist item:", error);
      toast.error("Couldn't update checklist item. Try again.");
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
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading trip"
        className="min-h-screen bg-cream dark:bg-navy-900"
      >
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 sm:py-6 space-y-5">
          <Skeleton className="h-4 w-32" />
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Skeleton className="h-8 w-64" />
              <div className="flex gap-2">
                <Skeleton className="h-9 w-24 rounded-lg" />
                <Skeleton className="h-9 w-24 rounded-lg" />
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <SkeletonText width="w-40" />
              <SkeletonText width="w-28" />
              <SkeletonText width="w-24" />
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4">
            <div className="panel space-y-2.5 hidden lg:block">
              <Skeleton className="h-8 w-full rounded-lg" />
              <Skeleton className="h-8 w-full rounded-lg" />
              <Skeleton className="h-8 w-full rounded-lg" />
              <Skeleton className="h-8 w-3/4 rounded-lg" />
            </div>
            <div className="panel space-y-4">
              <SkeletonTitle width="w-48" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <EmptyState
            icon="trip"
            message="Trip not found"
            subMessage="This trip doesn't exist, may have been deleted, or you don't have access to it."
            actionLabel="Back to trips"
            actionHref="/trips"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-cream dark:bg-navy-900 min-h-screen">
      {/* Floating Trip Header - appears when main header scrolls out */}
      <FloatingTripHeader trip={trip} observeRef={tripHeaderRef} />

      {/* The app shell already renders the page's <main>. */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 sm:py-6">
        <Breadcrumbs
          className="max-sm:[&_a]:inline-flex max-sm:[&_a]:min-h-[44px] max-sm:[&_a]:items-center !mb-1 sm:!mb-3"
          items={[
            {
              label: "Trips",
              href: "/trips",
              onClick: () => clearTripsPageState("trips-page"),
            },
            { label: trip.title },
          ]}
        />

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

        {/* Trip Series Navigation */}
        {trip.series && (
          <TripSeriesNav
            tripId={trip.id}
            seriesId={trip.series.id}
            seriesName={trip.series.name}
          />
        )}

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
      </div>

      {/* Tags Modal */}
      {showTagsModal && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <TagsModal
              tripId={trip.id}
              onClose={() => setShowTagsModal(false)}
              onTagsUpdated={() => {
                void queryClient.invalidateQueries({ queryKey: queryKeys.tags.all });
                void queryClient.invalidateQueries({ queryKey: queryKeys.albums.all });
                void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
                void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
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
    </div>
  );
}
