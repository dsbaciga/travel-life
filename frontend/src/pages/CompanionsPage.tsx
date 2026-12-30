import { useState, useEffect, useRef } from "react";
import { useShowBudget } from '../hooks/useShowBudget';
import { LIBRARY_BACK_LINK } from "../components/LibraryBackLink";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import companionService from "../services/companion.service";
import tripService from "../services/trip.service";
import immichService from "../services/immich.service";
import { queryKeys } from "../lib/queryKeys";
import type { Companion } from "../types/companion";
import type { Trip } from "../types/trip";
import toast from "react-hot-toast";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import CompanionAvatar from "../components/CompanionAvatar";
import ImmichBrowser from "../components/ImmichBrowser";
import type { ImmichAsset } from "../types/immich";

// Import shared utilities
import { getTripStatusColor } from "../utils/statusColors";
import { formatDate } from "../utils/dateFormat";

// Import reusable components
import LoadingSpinner from "../components/LoadingSpinner";
import EmptyState, { EmptyIllustrations } from "../components/EmptyState";
import PageHeader from "../components/PageHeader";
import Modal from "../components/Modal";
import FormModal from "../components/FormModal";
import FormModalFooter from "../components/shared/FormModalFooter";
import { TrashIcon, ChevronRightIcon, PlusIcon } from "../components/icons";
import DietaryTagSelector from "../components/DietaryTagSelector";
import DietaryBadges from "../components/DietaryBadges";
import Icon from "../components/ui/Icon";
import ActionsMenu from "../components/ui/ActionsMenu";

interface CompanionWithTrips extends Companion {
  tripAssignments?: Array<{
    trip: {
      id: number;
      title: string;
      status: string;
      startDate: string | null;
      endDate: string | null;
    };
  }>;
}

let immichConfiguredCache: boolean | null = null;

export default function CompanionsPage() {
  const showCosts = useShowBudget();
  const queryClient = useQueryClient();
  // Shared-travel dossiers count trips and places, so any companion change makes them stale.
  const invalidateDossiers = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.companions.dossierAll });
  const invalidateCompanions = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.companions.all });

  const {
    data: companions = [],
    isLoading: loading,
    isError: companionsError,
    errorUpdatedAt: companionsErrorAt,
  } = useQuery({
    queryKey: queryKeys.companions.all,
    queryFn: () => companionService.getCompanionsByUser(),
  });

  const lastErrorAtRef = useRef(0);
  useEffect(() => {
    if (companionsError && companionsErrorAt > lastErrorAtRef.current) {
      lastErrorAtRef.current = companionsErrorAt;
      toast.error("Couldn't load companions. Try again.");
    }
  }, [companionsError, companionsErrorAt]);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([]);
  const [editingCompanion, setEditingCompanion] = useState<Companion | null>(
    null
  );
  const [showTripsModal, setShowTripsModal] = useState(false);
  const [selectedCompanionTrips, setSelectedCompanionTrips] =
    useState<CompanionWithTrips | null>(null);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [showAddToTripModal, setShowAddToTripModal] = useState(false);
  const [selectedCompanionForTrip, setSelectedCompanionForTrip] =
    useState<Companion | null>(null);
  const [allTrips, setAllTrips] = useState<Trip[]>([]);
  const [loadingAllTrips, setLoadingAllTrips] = useState(false);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [showImmichBrowser, setShowImmichBrowser] = useState(false);
  const [immichTargetCompanion, setImmichTargetCompanion] = useState<Companion | null>(null);
  const [immichConfigured, setImmichConfigured] = useState(false);

  // Check if Immich is configured (cached per session to avoid repeated API calls)
  useEffect(() => {
    if (immichConfiguredCache !== null) {
      setImmichConfigured(immichConfiguredCache);
      return;
    }
    const checkImmich = async () => {
      try {
        await immichService.getAssets({ take: 1 });
        immichConfiguredCache = true;
        setImmichConfigured(true);
      } catch {
        immichConfiguredCache = false;
        setImmichConfigured(false);
      }
    };
    checkImmich();
  }, []);

  const handleCreateCompanion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await companionService.createCompanion({
        name,
        email: email || undefined,
        phone: phone || undefined,
        notes: notes || undefined,
        dietaryPreferences: dietaryPreferences.length > 0 ? dietaryPreferences : undefined,
      });
      toast.success("Companion created");
      resetForm();
      await invalidateCompanions();
    } catch {
      toast.error("Couldn't create companion. Try again.");
    }
  };

  const handleUpdateCompanion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompanion) return;

    try {
      await companionService.updateCompanion(editingCompanion.id, {
        name,
        email: email || null,
        phone: phone || null,
        notes: notes || null,
        dietaryPreferences,
      });
      toast.success("Companion updated");
      void invalidateDossiers();
      resetForm();
      void invalidateCompanions();
    } catch {
      toast.error("Couldn't update companion. Try again.");
    }
  };

  const handleDeleteCompanion = async (companionId: number) => {
    const confirmed = await confirm({
      title: "Delete companion",
      message: "This companion is removed from all trips.",
      confirmLabel: "Delete companion",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await companionService.deleteCompanion(companionId);
      toast.success("Companion deleted");
      void invalidateDossiers();
      void invalidateCompanions();
    } catch {
      toast.error("Couldn't delete companion. Try again.");
    }
  };

  const startEdit = (companion: Companion) => {
    setEditingCompanion(companion);
    setName(companion.name);
    setEmail(companion.email || "");
    setPhone(companion.phone || "");
    setNotes(companion.notes || "");
    setDietaryPreferences(companion.dietaryPreferences || []);
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingCompanion(null);
    setName("");
    setEmail("");
    setPhone("");
    setNotes("");
    setDietaryPreferences([]);
  };

  const handleShowTrips = async (companionId: number) => {
    try {
      setLoadingTrips(true);
      setShowTripsModal(true);
      const companionWithTrips = (await companionService.getCompanionById(
        companionId
      )) as CompanionWithTrips;
      setSelectedCompanionTrips(companionWithTrips);
    } catch {
      toast.error("Couldn't load trips. Try again.");
      setShowTripsModal(false);
    } finally {
      setLoadingTrips(false);
    }
  };

  const closeTripsModal = () => {
    setShowTripsModal(false);
    setSelectedCompanionTrips(null);
  };

  const handleOpenAddToTrip = async (companion: Companion) => {
    try {
      setLoadingAllTrips(true);
      setShowAddToTripModal(true);
      setSelectedCompanionForTrip(companion);

      // Fetch all trips (reusing cached trip list) and companion details to filter out already assigned trips
      const [tripsData, companionWithTrips] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: queryKeys.trips.list({ limit: 1000 }),
          queryFn: () => tripService.getTrips({ limit: 1000 }),
        }),
        companionService.getCompanionById(
          companion.id
        ) as Promise<CompanionWithTrips>,
      ]);

      // Filter out trips the companion is already assigned to
      const assignedTripIds = new Set(
        companionWithTrips.tripAssignments?.map(
          (assignment) => assignment.trip.id
        ) || []
      );
      const availableTrips = tripsData.trips.filter(
        (trip) => !assignedTripIds.has(trip.id)
      );

      setAllTrips(availableTrips);
    } catch {
      toast.error("Couldn't load trips. Try again.");
      setShowAddToTripModal(false);
    } finally {
      setLoadingAllTrips(false);
    }
  };

  const handleAddToTrip = async (tripId: number) => {
    if (!selectedCompanionForTrip) return;

    try {
      await companionService.linkCompanionToTrip(
        tripId,
        selectedCompanionForTrip.id
      );
      toast.success("Companion added to trip");
      void invalidateDossiers();
      void queryClient.invalidateQueries({ queryKey: queryKeys.tripItems.companions(tripId) });
      setShowAddToTripModal(false);
      setSelectedCompanionForTrip(null);
      setAllTrips([]);
      // Refresh companions to update counts
      void invalidateCompanions();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      if (error.response?.data?.message?.includes("already linked")) {
        toast.error("Companion already added to this trip");
      } else {
        toast.error("Couldn't add companion to trip. Try again.");
      }
    }
  };

  const closeAddToTripModal = () => {
    setShowAddToTripModal(false);
    setSelectedCompanionForTrip(null);
    setAllTrips([]);
  };

  const handleOpenImmichBrowser = (companion: Companion) => {
    setImmichTargetCompanion(companion);
    setShowImmichBrowser(true);
  };

  const handleImmichSelect = async (assets: ImmichAsset[]) => {
    if (!immichTargetCompanion || assets.length === 0) return;

    try {
      const updated = await companionService.setImmichAvatar(
        immichTargetCompanion.id,
        assets[0].id
      );
      toast.success("Avatar updated from Immich");
      void invalidateDossiers();
      // Update companion in cache
      queryClient.setQueryData<Companion[]>(queryKeys.companions.all, (prev) =>
        prev?.map((c) => (c.id === updated.id ? { ...c, avatarUrl: updated.avatarUrl } : c)) ?? []
      );
    } catch {
      toast.error("Couldn't set avatar. Try again.");
    }

    setShowImmichBrowser(false);
    setImmichTargetCompanion(null);
  };

  const handleAvatarUpdate = (updated: Companion) => {
    void invalidateDossiers();
    queryClient.setQueryData<Companion[]>(queryKeys.companions.all, (prev) =>
      prev?.map((c) => (c.id === updated.id ? { ...c, avatarUrl: updated.avatarUrl } : c)) ?? []
    );
  };

  const handleRemoveFromTrip = async (
    tripId: number,
    companionId: number,
    e: React.MouseEvent
  ) => {
    e.preventDefault(); // Prevent Link navigation
    e.stopPropagation(); // Stop event bubbling

    const confirmed = await confirm({
      title: "Remove from trip",
      message: "This companion is removed from the trip. They stay in your companions list.",
      confirmLabel: "Remove from trip",
      variant: "warning",
    });
    if (!confirmed) return;

    try {
      await companionService.unlinkCompanionFromTrip(tripId, companionId);
      toast.success("Companion removed from trip");
      void invalidateDossiers();
      void queryClient.invalidateQueries({ queryKey: queryKeys.tripItems.companions(tripId) });

      // Refresh the companion's trips in the modal
      if (selectedCompanionTrips) {
        const updatedCompanion = (await companionService.getCompanionById(
          companionId
        )) as CompanionWithTrips;
        setSelectedCompanionTrips(updatedCompanion);
      }

      // Refresh companions list to update counts
      void invalidateCompanions();
    } catch {
      toast.error("Couldn't remove companion from trip. Try again.");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <LoadingSpinner.FullPage message="Loading companions…" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
      <ConfirmDialogComponent />
      
      <PageHeader
        title="Travel companions"
        subtitle="Manage your travel companions and add them to trips"
        backLink={LIBRARY_BACK_LINK}
        size="compact"
        action={{
          label: "Add companion",
          icon: "add",
          onClick: () => setShowForm(true),
        }}
      />

      {/* Create/Edit Companion Form */}
      <FormModal
        isOpen={showForm}
        onClose={resetForm}
        title={editingCompanion ? "Edit companion" : "Add new companion"}
        maxWidth="lg"
        formId="companion-form"
        footer={
          <FormModalFooter
            onCancel={resetForm}
            formId="companion-form"
            submitLabel={editingCompanion ? "Update companion" : "Create companion"}
            isEditMode={!!editingCompanion}
          />
        }
      >
        <form
          id="companion-form"
          onSubmit={
            editingCompanion ? handleUpdateCompanion : handleCreateCompanion
          }
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="companion-name" className="label">Name *</label>
              <input
                id="companion-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input"
                placeholder="John Doe"
                maxLength={100}
                required
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="companion-email" className="label">Email</label>
                <input
                  id="companion-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input"
                  placeholder="john@example.com"
                />
              </div>
              <div>
                <label htmlFor="companion-phone" className="label">Phone</label>
                <input
                  id="companion-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input"
                  placeholder="+1 (555) 123-4567"
                  maxLength={20}
                />
              </div>
            </div>
            <div>
              <label htmlFor="companion-notes" className="label">Notes</label>
              <textarea
                id="companion-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input"
                rows={3}
                placeholder="Additional information about this companion…"
                maxLength={1000}
              />
            </div>
            <div>
              <label htmlFor="companion-dietary" className="label">Dietary preferences</label>
              <p className="text-xs text-slate dark:text-dusk-400 mb-2">
                Track dietary restrictions to easily find suitable restaurants when traveling together.
              </p>
              <DietaryTagSelector
                id="companion-dietary"
                selectedTags={dietaryPreferences}
                onChange={setDietaryPreferences}
                compact
              />
            </div>
          </div>
        </form>
      </FormModal>

      {/* Companions List */}
      <div>
        {companions.length === 0 ? (
          <EmptyState
            icon={<EmptyIllustrations.NoCompanions />}
            message="No travel companions yet"
            subMessage={
              showCosts
                ? 'Add the people you travel with so you can share trips and split costs.'
                : 'Add the people you travel with so you can share trips.'
            }
            actionLabel="Add companion"
            onAction={() => setShowForm(true)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Sort companions to show "Myself" first */}
            {[...companions]
              .sort((a, b) => {
                if (a.isMyself && !b.isMyself) return -1;
                if (!a.isMyself && b.isMyself) return 1;
                return a.name.localeCompare(b.name);
              })
              .map((companion) => {
                const tripCount = companion._count?.tripAssignments ?? 0;
                return (
                  // The name's link covers the card (`after:inset-0`), so a click anywhere opens the
                  // dossier; every other control sits above it with `relative z-10`.
                  <div
                    key={companion.id}
                    className={`panel group relative flex flex-col gap-3 transition-colors hover:border-primary-300 dark:hover:border-dusk-500 ${
                      companion.isMyself ? "border-primary-300 dark:border-gold/50" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="relative z-10 flex-none">
                        <CompanionAvatar
                          companion={companion}
                          size="lg"
                          editable
                          onUpdate={handleAvatarUpdate}
                          showImmichOption={immichConfigured}
                          onOpenImmichBrowser={() => handleOpenImmichBrowser(companion)}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="min-w-0 font-display text-base font-semibold text-charcoal dark:text-white break-words [overflow-wrap:anywhere] sm:truncate">
                            <Link
                              to={`/companions/${companion.id}`}
                              className="rounded after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary-500/60 group-hover:text-primary-700 dark:focus-visible:after:ring-gold/60 dark:group-hover:text-gold"
                            >
                              {companion.name}
                            </Link>
                          </h3>
                          {companion.isMyself && (
                            <span className="text-xs bg-primary-100 dark:bg-gold/15 text-primary-800 dark:text-gold px-2 py-0.5 rounded-full flex-shrink-0">
                              You
                            </span>
                          )}
                        </div>
                        <p className="text-sm tabular-nums text-slate dark:text-dusk-400">
                          {tripCount === 0 ? "No trips yet" : tripCount === 1 ? "1 trip" : `${tripCount} trips`}
                        </p>
                      </div>
                      <div className="relative z-10 -mr-1 -mt-1 flex-none">
                        <ActionsMenu
                          ariaLabel={`Actions for ${companion.name}`}
                          items={[
                            ...(tripCount > 0
                              ? [{ label: "View trips", icon: "trip" as const, onSelect: () => handleShowTrips(companion.id) }]
                              : []),
                            { label: "Edit", icon: "edit", onSelect: () => startEdit(companion) },
                            { label: "Delete", icon: "delete", danger: true, onSelect: () => handleDeleteCompanion(companion.id) },
                          ]}
                        />
                      </div>
                    </div>

                    {companion.dietaryPreferences && companion.dietaryPreferences.length > 0 && (
                      <DietaryBadges tags={companion.dietaryPreferences} maxDisplay={3} size="sm" />
                    )}

                    {(companion.email || companion.phone) && (
                      <div className="flex flex-col items-start gap-1 text-sm">
                        {companion.email && (
                          <a
                            href={`mailto:${companion.email}`}
                            className="focus-ring relative z-10 inline-flex max-w-full items-center gap-2 rounded text-slate hover:text-charcoal hover:underline dark:text-dusk-300 dark:hover:text-white"
                          >
                            <Icon name="mail" size={16} className="flex-none" />
                            <span className="truncate">{companion.email}</span>
                          </a>
                        )}
                        {companion.phone && (
                          <a
                            href={`tel:${companion.phone}`}
                            className="focus-ring relative z-10 inline-flex max-w-full items-center gap-2 rounded text-slate hover:text-charcoal hover:underline dark:text-dusk-300 dark:hover:text-white"
                          >
                            <Icon name="phone" size={16} className="flex-none" />
                            <span className="truncate">{companion.phone}</span>
                          </a>
                        )}
                      </div>
                    )}

                    {companion.notes && (
                      <p className="line-clamp-2 whitespace-pre-line text-sm text-slate dark:text-dusk-400">
                        {companion.notes}
                      </p>
                    )}

                    <div className="mt-auto pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenAddToTrip(companion)}
                        aria-label={`Add ${companion.name} to trip`}
                        className="btn-ghost-sm relative z-10"
                      >
                        <Icon name="add" size={16} />
                        Add to trip
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Trips Modal */}
      <Modal
        isOpen={showTripsModal}
        onClose={closeTripsModal}
        title={`${selectedCompanionTrips?.name}'s trips`}
        maxWidth="2xl"
        footer={
          <button onClick={closeTripsModal} className="w-full btn btn-secondary btn-sm">
            Close
          </button>
        }
      >
        {loadingTrips ? (
          <div className="text-center py-8">
            <LoadingSpinner label="Loading trips…" />
          </div>
        ) : selectedCompanionTrips?.tripAssignments &&
          selectedCompanionTrips.tripAssignments.length > 0 ? (
          <div className="space-y-3">
            {selectedCompanionTrips.tripAssignments.map((assignment) => (
              <div
                key={assignment.trip.id}
                className="flex items-center gap-3 rounded-xl border border-gray-200 bg-cream p-3 dark:border-dusk-700 dark:bg-navy-900"
              >
                {/* Trash icon button on left */}
                <button
                  onClick={(e) =>
                    handleRemoveFromTrip(
                      assignment.trip.id,
                      selectedCompanionTrips.id,
                      e
                    )
                  }
                  className="btn-link-danger-sm min-w-[36px] flex-shrink-0 justify-center"
                  title="Remove companion from this trip"
                  aria-label="Remove companion from this trip"
                >
                  <TrashIcon />
                </button>

                <Link
                  to={`/trips/${assignment.trip.id}`}
                  onClick={closeTripsModal}
                  className="focus-ring flex-1 rounded-lg transition-opacity hover:opacity-80"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="font-display font-semibold text-base text-charcoal dark:text-white mb-1">
                        {assignment.trip.title}
                      </h3>
                      <div className="flex items-center gap-3 text-xs tabular-nums text-slate dark:text-dusk-400">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${getTripStatusColor(assignment.trip.status)}`}>
                          {assignment.trip.status}
                        </span>
                        {assignment.trip.startDate && (
                          <span>
                            {formatDate(assignment.trip.startDate)}
                            {assignment.trip.endDate &&
                              ` - ${formatDate(assignment.trip.endDate)}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-slate dark:text-dusk-400 flex-shrink-0 ml-2" />
                  </div>
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState.Compact icon="beach" message="No trips yet" />
        )}
      </Modal>

      {/* Add to Trip Modal */}
      <Modal
        isOpen={showAddToTripModal}
        onClose={closeAddToTripModal}
        title={`Add ${selectedCompanionForTrip?.name} to trip`}
        maxWidth="2xl"
        footer={
          <button onClick={closeAddToTripModal} className="w-full btn btn-secondary btn-sm">
            Cancel
          </button>
        }
      >
        {loadingAllTrips ? (
          <div className="text-center py-8">
            <LoadingSpinner label="Loading available trips…" />
          </div>
        ) : allTrips.length > 0 ? (
          <div className="space-y-3">
            {allTrips.map((trip) => (
              <button
                key={trip.id}
                onClick={() => handleAddToTrip(trip.id)}
                className="focus-ring w-full rounded-xl border border-gray-200 bg-cream p-3 text-left transition-colors hover:border-primary-300 dark:border-dusk-700 dark:bg-navy-900 dark:hover:border-dusk-500"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h3 className="font-display font-semibold text-base text-charcoal dark:text-white mb-1">
                      {trip.title}
                    </h3>
                    <div className="flex items-center gap-3 text-xs tabular-nums text-slate dark:text-dusk-400">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getTripStatusColor(trip.status)}`}>
                        {trip.status}
                      </span>
                      {trip.startDate && (
                        <span>
                          {formatDate(trip.startDate)}
                          {trip.endDate && ` - ${formatDate(trip.endDate)}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <PlusIcon className="w-5 h-5 text-primary-600 dark:text-gold flex-shrink-0 ml-2" />
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <div className="mb-2 flex justify-center">
              <Icon name="success" size={40} className="text-primary-600 dark:text-gold" />
            </div>
            <p className="text-charcoal dark:text-warm-gray font-semibold mb-1">
              All caught up
            </p>
            <p className="text-slate dark:text-dusk-400">
              {selectedCompanionForTrip?.name} is already added to all
              your trips
            </p>
          </div>
        )}
      </Modal>

      {/* Immich Browser Modal for Avatar Selection */}
      <Modal
        isOpen={showImmichBrowser}
        onClose={() => {
          setShowImmichBrowser(false);
          setImmichTargetCompanion(null);
        }}
        title="Choose avatar from Immich"
        maxWidth="6xl"
      >
        <ImmichBrowser
          onSelect={handleImmichSelect}
          onClose={() => {
            setShowImmichBrowser(false);
            setImmichTargetCompanion(null);
          }}
        />
      </Modal>
    </div>
    </div>
  );
}
