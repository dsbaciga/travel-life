import { useState, useEffect, useRef, Suspense, lazy } from "react";
import { useParams, useNavigate, useLocation, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import userService from "../services/user.service";
import checklistService from "../services/checklist.service";
import TripSeriesNav from "../components/TripSeriesNav";
import LoadingSpinner from "../components/LoadingSpinner";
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

  const [userTimezone, setUserTimezone] = useState<string>("");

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
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 dark:border-gold mx-auto"></div>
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
    </div>
  );
}
