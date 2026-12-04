import Icon from './ui/Icon';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useState, useEffect, useCallback, useMemo, useId } from "react";
import type { Activity } from "../types/activity";
import type { Transportation } from "../types/transportation";
import { isTransportationType } from "../types/transportation";
import type { ActivityCategory } from "../types/user";
import activityService from "../services/activity.service";
import transportationService from "../services/transportation.service";
import { useInvalidateEntityLinks } from "../hooks/useInvalidateEntityLinks";
import userService from "../services/user.service";
import toast from "react-hot-toast";
import { useFormFields } from "../hooks/useFormFields";
import { useTimeRangeDefaults } from "../hooks/useTimeRangeDefaults";
import type { DateTimeParts } from "../utils/dateTimeDefaults";
import EmptyState from "./EmptyState";
import TimezoneSelect from "./TimezoneSelect";
import LinkedEntitiesDisplay from "./LinkedEntitiesDisplay";
import CostCurrencyFields from "./CostCurrencyFields";
import BookingFields from "./BookingFields";
import FormModal from "./FormModal";
import FormSection from "./FormSection";
import ActivityForm, { type ActivityFormData } from "./forms/ActivityForm";
import PlacePicker from "./PlacePicker";
import { formatCurrency } from '../utils/formatCurrency';
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import ScheduleOnDay from "./ScheduleOnDay";
import { useUnscheduledBlocks } from "./trip-detail/useUnscheduledBlocks";
import { useTripLinks } from "../utils/tripLinks";
import { unscheduledTitle, type ChronicleBlock } from "../utils/dayChronicle";
import { invalidateTripItems } from "../lib/invalidateTripItems";
import { safeHref } from "../utils/safeUrl";

interface UnscheduledItemsProps {
  tripId: number;
  tripTimezone?: string | null;
  tripStartDate?: string | null;
  onUpdate?: () => void;
}

type EntityType = "activity" | "transportation";

/** The list on show: the two kinds edited here, and everything else with no day yet. */
type Section = EntityType | "other";

interface TransportationFormFields {
  type: string;
  fromLocationId: number | undefined;
  toLocationId: number | undefined;
  fromLocationName: string;
  toLocationName: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  startTimezone: string;
  endTimezone: string;
  carrier: string;
  vehicleNumber: string;
  confirmationNumber: string;
  cost: string;
  currency: string;
  notes: string;
}

const initialTransportationFormState: TransportationFormFields = {
  type: "flight",
  fromLocationId: undefined,
  toLocationId: undefined,
  fromLocationName: "",
  toLocationName: "",
  departureDate: "",
  departureTime: "",
  arrivalDate: "",
  arrivalTime: "",
  startTimezone: "",
  endTimezone: "",
  carrier: "",
  vehicleNumber: "",
  confirmationNumber: "",
  cost: "",
  currency: "USD",
  notes: "",
};

const OTHER_KIND_LABELS: Record<ChronicleBlock["entityType"], string> = {
  activity: "Activity",
  transportation: "Transport",
  lodging: "Stay",
  custom: "Custom item",
  food: "Meal",
  journal: "Journal entry",
  expense: "Expense",
};

export default function UnscheduledItems({
  tripId,
  tripTimezone,
  tripStartDate,
  onUpdate,
}: UnscheduledItemsProps) {
  const [allActivities, setAllActivities] = useState<Activity[]>([]); // For parent selection
  const [allTransportation, setAllTransportation] = useState<Transportation[]>([]);
  const [activityCategories, setActivityCategories] = useState<ActivityCategory[]>([]);
  const [activeSection, setActiveSection] = useState<Section>("activity");
  const invalidateEntityLinks = useInvalidateEntityLinks();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingType, setEditingType] = useState<EntityType | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const addMenuHeadingId = useId();
  // Activity-specific state for shared form
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [editingActivityLocationId, setEditingActivityLocationId] = useState<number | null>(null);
  const [activityFormKey, setActivityFormKey] = useState(0);

  useEffect(() => {
    if (!showAddMenu) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowAddMenu(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [showAddMenu]);

  const transportationForm = useFormFields<TransportationFormFields>(
    initialTransportationFormState
  );
  // Suggests the missing half of the departure/arrival pair (one hour apart) without
  // overwriting anything the user typed. Activities get this from ActivityForm.
  const {
    deriveEnd: deriveArrival,
    deriveStart: deriveDeparture,
    setAutoFilled: setTransportationAutoFilled,
  } = useTimeRangeDefaults();

  const loadUserCategories = useCallback(async () => {
    try {
      const user = await userService.getMe();
      setActivityCategories(user.activityCategories ?? []);
    } catch {
      console.error("Failed to load activity categories");
    }
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      const [activitiesData, transportationData] = await Promise.all([
        activityService.getActivitiesByTrip(tripId),
        transportationService.getTransportationByTrip(tripId),
      ]);

      // Store all activities for parent selection
      setAllActivities(activitiesData);

      setAllTransportation(transportationData);
    } catch {
      toast.error("Couldn't load data. Try again.");
    }
  }, [tripId]);

  useEffect(() => {
    loadAllData();
    loadUserCategories();
  }, [loadAllData, loadUserCategories]);

  const resetForm = () => {
    transportationForm.reset();
    // A blank form has nothing suggested yet, so neither side is ours to overwrite.
    setTransportationAutoFilled({ start: false, end: false });
    setEditingId(null);
    setEditingType(null);
    setIsCreating(false);
    setShowAddMenu(false);
    setShowFormModal(false);
    setEditingActivity(null);
    setEditingActivityLocationId(null);
    setActivityFormKey((k) => k + 1);
  };

  // Departure and arrival each offer the other a default an hour away, but only while
  // that other side is still empty or holds a value this form suggested.
  const applyDepartureChange = (next: DateTimeParts) => {
    transportationForm.handleChange("departureDate", next.date);
    transportationForm.handleChange("departureTime", next.time);

    const derived = deriveArrival(next, {
      date: transportationForm.values.arrivalDate,
      time: transportationForm.values.arrivalTime,
    });
    if (derived) {
      transportationForm.handleChange("arrivalDate", derived.date);
      transportationForm.handleChange("arrivalTime", derived.time);
    }
  };

  const applyArrivalChange = (next: DateTimeParts) => {
    transportationForm.handleChange("arrivalDate", next.date);
    transportationForm.handleChange("arrivalTime", next.time);

    const derived = deriveDeparture(next, {
      date: transportationForm.values.departureDate,
      time: transportationForm.values.departureTime,
    });
    if (derived) {
      transportationForm.handleChange("departureDate", derived.date);
      transportationForm.handleChange("departureTime", derived.time);
    }
  };

  // Start creating a new entity of the specified type
  const handleStartCreate = (type: EntityType) => {
    resetForm();
    setIsCreating(true);
    setEditingType(type);
    setActiveSection(type);
    setShowAddMenu(false);
    setShowFormModal(true);
  };

  const handleEditActivity = (activity: Activity) => {
    const locationId: number | null = activity.locationId ?? null;

    setEditingId(activity.id);
    setEditingType("activity");
    setActiveSection("activity");
    setEditingActivity(activity);
    setEditingActivityLocationId(locationId);
    setShowFormModal(true);
  };

  const handleActivityFormSubmit = async (data: ActivityFormData, newLocationId: number | null) => {
    setIsSubmitting(true);
    try {
      if (isCreating) {
        // Create the activity
        await activityService.createActivity({
          tripId,
          locationId: newLocationId,
          name: data.name,
          description: data.description || undefined,
          category: data.category || undefined,
          parentId: data.parentId,
          allDay: data.allDay,
          startTime: data.startTime || undefined,
          endTime: data.endTime || undefined,
          timezone: data.timezone || undefined,
          cost: data.cost || undefined,
          currency: data.currency || undefined,
          bookingUrl: data.bookingUrl || undefined,
          bookingReference: data.bookingReference || undefined,
          notes: data.notes || undefined,
        });
        toast.success("Activity created");

      } else if (editingId) {
        // Update the activity
        await activityService.updateActivity(editingId, {
          locationId: newLocationId,
          name: data.name,
          description: data.description,
          category: data.category,
          parentId: data.parentId,
          allDay: data.allDay,
          startTime: data.startTime,
          endTime: data.endTime,
          timezone: data.timezone,
          cost: data.cost,
          currency: data.currency,
          bookingUrl: data.bookingUrl,
          bookingReference: data.bookingReference,
          notes: data.notes,
        });
        toast.success("Activity updated");

      }

      resetForm();
      // The linked location renders this activity in its own Linked Items list.
      invalidateEntityLinks(tripId);
      loadAllData();
      invalidateTripItems(queryClient, tripId);
      onUpdate?.();
    } catch {
      toast.error("Couldn't save activity. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const handleDeleteActivity = async (activityId: number) => {
    const confirmed = await confirm({
      title: 'Delete activity',
      message: 'This activity is deleted. You can\'t undo this.',
      confirmLabel: 'Delete activity',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      await activityService.deleteActivity(activityId);
      toast.success('Activity deleted');
      loadAllData();
      invalidateTripItems(queryClient, tripId);
      onUpdate?.();
    } catch {
      toast.error("Couldn't delete activity. Try again.");
    }
  };

  const handleEditTransportation = (transport: Transportation) => {
    setEditingId(transport.id);
    setEditingType("transportation");
    setActiveSection("transportation");
    // A saved leg's times are the user's; only a still-empty side gets filled in.
    setTransportationAutoFilled({ start: false, end: false });
    transportationForm.handleChange("type", transport.type);
    transportationForm.handleChange(
      "fromLocationId",
      transport.fromLocationId || undefined
    );
    transportationForm.handleChange(
      "toLocationId",
      transport.toLocationId || undefined
    );
    transportationForm.handleChange(
      "fromLocationName",
      transport.fromLocationName || ""
    );
    transportationForm.handleChange(
      "toLocationName",
      transport.toLocationName || ""
    );
    transportationForm.handleChange(
      "startTimezone",
      transport.startTimezone || ""
    );
    transportationForm.handleChange(
      "endTimezone",
      transport.endTimezone || ""
    );
    transportationForm.handleChange("carrier", transport.carrier || "");
    transportationForm.handleChange(
      "vehicleNumber",
      transport.vehicleNumber || ""
    );
    transportationForm.handleChange(
      "confirmationNumber",
      transport.confirmationNumber || ""
    );
    transportationForm.handleChange("cost", transport.cost?.toString() || "");
    transportationForm.handleChange("currency", transport.currency || "USD");
    transportationForm.handleChange("notes", transport.notes || "");

    // Handle date/time fields
    if (transport.departureTime) {
      const dt = new Date(transport.departureTime);
      transportationForm.handleChange(
        "departureDate",
        dt.toISOString().slice(0, 10)
      );
      transportationForm.handleChange(
        "departureTime",
        dt.toISOString().slice(11, 16)
      );
    }
    if (transport.arrivalTime) {
      const dt = new Date(transport.arrivalTime);
      transportationForm.handleChange(
        "arrivalDate",
        dt.toISOString().slice(0, 10)
      );
      transportationForm.handleChange(
        "arrivalTime",
        dt.toISOString().slice(11, 16)
      );
    }

    setShowFormModal(true);
  };

  const handleSubmitTransportation = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isCreating && !editingId) return;

    const transportationType = transportationForm.values.type;
    if (!isTransportationType(transportationType)) {
      toast.error("Select a valid transport type");
      return;
    }

    setIsSubmitting(true);
    try {
      let departureTimeISO: string | null = null;
      let arrivalTimeISO: string | null = null;

      if (
        transportationForm.values.departureDate &&
        transportationForm.values.departureTime
      ) {
        departureTimeISO = `${transportationForm.values.departureDate}T${transportationForm.values.departureTime}:00`;
      }
      if (
        transportationForm.values.arrivalDate &&
        transportationForm.values.arrivalTime
      ) {
        arrivalTimeISO = `${transportationForm.values.arrivalDate}T${transportationForm.values.arrivalTime}:00`;
      }

      // The `|| null` on the text fields is deliberate: the form holds "" for an
      // empty input, and the API stores an absent value as null rather than an
      // empty string. `??` would not do this, since "" is neither null nor
      // undefined. The numeric ids use `??` so that a legitimate 0 would survive.
      const updateData = {
        type: transportationType,
        fromLocationId: transportationForm.values.fromLocationId ?? null,
        toLocationId: transportationForm.values.toLocationId ?? null,
        fromLocationName: transportationForm.values.fromLocationName || null,
        toLocationName: transportationForm.values.toLocationName || null,
        departureTime: departureTimeISO,
        arrivalTime: arrivalTimeISO,
        startTimezone: transportationForm.values.startTimezone || null,
        endTimezone: transportationForm.values.endTimezone || null,
        carrier: transportationForm.values.carrier || null,
        vehicleNumber: transportationForm.values.vehicleNumber || null,
        confirmationNumber:
          transportationForm.values.confirmationNumber || null,
        cost: transportationForm.values.cost
          ? parseFloat(transportationForm.values.cost)
          : null,
        currency: transportationForm.values.currency || null,
        notes: transportationForm.values.notes || null,
      };

      if (isCreating) {
        await transportationService.createTransportation({ ...updateData, tripId });
        toast.success("Transport created");
      } else if (editingId !== null) {
        await transportationService.updateTransportation(editingId, updateData);
        toast.success("Transport updated");
      }

      resetForm();
      loadAllData();
      invalidateTripItems(queryClient, tripId);
      onUpdate?.();
    } catch {
      toast.error("Couldn't save transport. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // The same list as the Triage tray and the tab's count: what has no day yet, by the Chronicle's rules.
  const { blocks: unscheduledBlocks, isLoading: blocksLoading } = useUnscheduledBlocks(tripId, tripTimezone);
  const tripLinks = useTripLinks();
  const totalCount = unscheduledBlocks.length;
  const activityIds = useMemo(
    () => new Set(unscheduledBlocks.filter((b) => b.entityType === "activity").map((b) => b.entityId)),
    [unscheduledBlocks]
  );
  const transportIds = useMemo(
    () => new Set(unscheduledBlocks.filter((b) => b.entityType === "transportation").map((b) => b.entityId)),
    [unscheduledBlocks]
  );
  const activities = useMemo(() => allActivities.filter((a) => activityIds.has(a.id)), [allActivities, activityIds]);
  const transportation = useMemo(
    () => allTransportation.filter((t) => transportIds.has(t.id)),
    [allTransportation, transportIds]
  );
  const otherBlocks = useMemo(
    () => unscheduledBlocks.filter((b) => b.entityType !== "activity" && b.entityType !== "transportation"),
    [unscheduledBlocks]
  );
  const blockFor = (type: "activity" | "transportation", id: number): ChronicleBlock | undefined =>
    unscheduledBlocks.find((b) => b.entityType === type && b.entityId === id);
  // A new day changes the lists this component loads itself, too.
  const handleScheduled = () => {
    loadAllData();
    onUpdate?.();
  };

  const transportationTypeLabels: Record<string, string> = {
    flight: "Flight",
    train: "Train",
    bus: "Bus",
    car: "Car",
    ferry: "Ferry",
    bicycle: "Bicycle",
    walk: "Walk",
    other: "Other",
  };

  return (
    <div className="space-y-6">
      <ConfirmDialogComponent />
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
          No day yet
        </h2>

        {/* Add Button */}
        <button
          type="button"
          onClick={() => setShowAddMenu(true)}
          className="btn btn-primary"
        >
          + Add item
        </button>
      </div>

      {/* Entity Type Chooser Modal */}
      {showAddMenu && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={addMenuHeadingId}
        >
          <div className="bg-white dark:bg-dusk-800 rounded-lg shadow-xl max-w-md w-full">
            <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-dusk-700">
              <h3 id={addMenuHeadingId} className="text-lg font-semibold text-gray-900 dark:text-white">
                Add new item
              </h3>
              <button
                type="button"
                onClick={() => setShowAddMenu(false)}
                aria-label="Close"
                className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-700 dark:text-dusk-400 dark:hover:text-dusk-200 hover:bg-gray-100 dark:hover:bg-dusk-700"
              >
                <Icon name="close" className="w-6 h-6" />
              </button>
            </div>

            <div className="p-4">
              <p className="text-sm text-gray-600 dark:text-dusk-400 mb-4">
                Choose the type of item to add:
              </p>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleStartCreate("activity")}
                  className="w-full p-4 text-left rounded-lg border border-gray-200 dark:border-dusk-700 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Icon name="activity" size={32} />
                    <div>
                      <div className="font-medium text-gray-900 dark:text-white">Activity</div>
                      <div className="text-sm text-gray-500 dark:text-dusk-400">Things to do, places to visit</div>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleStartCreate("transportation")}
                  className="w-full p-4 text-left rounded-lg border border-gray-200 dark:border-dusk-700 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Icon name="transportation" size={32} />
                    <div>
                      <div className="font-medium text-gray-900 dark:text-white">Transport</div>
                      <div className="text-sm text-gray-500 dark:text-dusk-400">Flights, trains, cars, etc.</div>
                    </div>
                  </div>
                </button>

              </div>
            </div>

            <div className="p-4 border-t border-gray-200 dark:border-dusk-700">
              <button
                type="button"
                onClick={() => setShowAddMenu(false)}
                className="w-full btn btn-secondary"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <p className="text-sm text-gray-600 dark:text-dusk-400">
        These have no day yet: activities, transport, custom items, meals, journal entries and expenses. Put one on a day and it joins that day.
      </p>

      {/* Section Tabs */}
      <div className="flex gap-2 border-b border-gray-200 dark:border-dusk-700">
        <button
          onClick={() => setActiveSection("activity")}
          className={`px-4 py-2 font-medium transition-colors border-b-2 ${
            activeSection === "activity"
              ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
              : "border-transparent text-gray-600 dark:text-dusk-400 hover:text-gray-900 dark:hover:text-dusk-200"
          }`}
        >
          Activities ({activities.length})
        </button>
        <button
          onClick={() => setActiveSection("transportation")}
          className={`px-4 py-2 font-medium transition-colors border-b-2 ${
            activeSection === "transportation"
              ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
              : "border-transparent text-gray-600 dark:text-dusk-400 hover:text-gray-900 dark:hover:text-dusk-200"
          }`}
        >
          Transport ({transportation.length})
        </button>
        <button
          onClick={() => setActiveSection("other")}
          className={`px-4 py-2 font-medium transition-colors border-b-2 ${
            activeSection === "other"
              ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
              : "border-transparent text-gray-600 dark:text-dusk-400 hover:text-gray-900 dark:hover:text-dusk-200"
          }`}
        >
          Other ({otherBlocks.length})
        </button>
      </div>

      {/* Activity Form Modal - Uses shared ActivityForm component */}
      <FormModal
        isOpen={showFormModal && editingType === "activity"}
        onClose={resetForm}
        title={isCreating ? "Add activity" : "Edit activity"}
        icon="activity"
        formId="unscheduled-activity-form"
        footer={
          <>
            <button
              type="button"
              onClick={resetForm}
              disabled={isSubmitting}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="unscheduled-activity-form"
              disabled={isSubmitting}
              className="btn btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "Saving…" : isCreating ? "Add activity" : "Update activity"}
            </button>
          </>
        }
      >
        <ActivityForm
          key={activityFormKey}
          formId="unscheduled-activity-form"
          tripId={tripId}
          activityCategories={activityCategories}
          tripTimezone={tripTimezone}
          tripStartDate={tripStartDate}
          existingActivities={allActivities}
          editingActivity={editingActivity}
          editingLocationId={editingActivityLocationId}
          onSubmit={handleActivityFormSubmit}
          defaultUnscheduled={true}
          showMoreOptionsDefault={!!editingActivity}
        />
      </FormModal>

      {/* Transportation Form Modal */}
      <FormModal
        isOpen={showFormModal && editingType === "transportation"}
        onClose={resetForm}
        title={isCreating ? "Add transport" : "Edit transport"}
        icon="transportation"
        formId="transportation-form"
        footer={
          <>
            <button
              type="button"
              onClick={resetForm}
              disabled={isSubmitting}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="transportation-form"
              disabled={isSubmitting}
              className="btn btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "Saving…" : isCreating ? "Add transport" : "Update transport"}
            </button>
          </>
        }
      >
        <form id="transportation-form" onSubmit={handleSubmitTransportation} className="space-y-6">
          <FormSection title="Type">
            <select
              id="unscheduled-transport-type"
              value={transportationForm.values.type}
              onChange={(e) =>
                transportationForm.handleChange("type", e.target.value)
              }
              className="input"
            >
              {Object.entries(transportationTypeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </FormSection>

          <FormSection title="Route">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="unscheduled-transport-from"
                  className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1"
                >
                  From
                </label>
                <PlacePicker
                  id="unscheduled-transport-from"
                  tripId={tripId}
                  value={transportationForm.values.fromLocationId}
                  onChange={(placeId) =>
                    transportationForm.handleChange("fromLocationId", placeId ?? undefined)
                  }
                />
                <input
                  type="text"
                  placeholder="Or type a place name"
                  aria-label="From, place name"
                  value={transportationForm.values.fromLocationName}
                  onChange={(e) =>
                    transportationForm.handleChange(
                      "fromLocationName",
                      e.target.value
                    )
                  }
                  className="input mt-2"
                />
              </div>
              <div>
                <label
                  htmlFor="unscheduled-transport-to"
                  className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1"
                >
                  To
                </label>
                <PlacePicker
                  id="unscheduled-transport-to"
                  tripId={tripId}
                  value={transportationForm.values.toLocationId}
                  onChange={(placeId) =>
                    transportationForm.handleChange("toLocationId", placeId ?? undefined)
                  }
                />
                <input
                  type="text"
                  placeholder="Or type a place name"
                  aria-label="To, place name"
                  value={transportationForm.values.toLocationName}
                  onChange={(e) =>
                    transportationForm.handleChange(
                      "toLocationName",
                      e.target.value
                    )
                  }
                  className="input mt-2"
                />
              </div>
            </div>
          </FormSection>

          <FormSection title="Schedule">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1">
                  Departure time
                </label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    aria-label="Departure date"
                    value={transportationForm.values.departureDate}
                    onChange={(e) =>
                      applyDepartureChange({
                        date: e.target.value,
                        time: transportationForm.values.departureTime,
                      })
                    }
                    className="input flex-1"
                  />
                  <input
                    type="time"
                    aria-label="Departure time"
                    value={transportationForm.values.departureTime}
                    onChange={(e) =>
                      applyDepartureChange({
                        date: transportationForm.values.departureDate,
                        time: e.target.value,
                      })
                    }
                    className="input flex-1"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1">
                  Arrival time
                </label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    aria-label="Arrival date"
                    value={transportationForm.values.arrivalDate}
                    onChange={(e) =>
                      applyArrivalChange({
                        date: e.target.value,
                        time: transportationForm.values.arrivalTime,
                      })
                    }
                    className="input flex-1"
                  />
                  <input
                    type="time"
                    aria-label="Arrival time"
                    value={transportationForm.values.arrivalTime}
                    onChange={(e) =>
                      applyArrivalChange({
                        date: transportationForm.values.arrivalDate,
                        time: e.target.value,
                      })
                    }
                    className="input flex-1"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TimezoneSelect
                value={transportationForm.values.startTimezone}
                onChange={(value) =>
                  transportationForm.handleChange("startTimezone", value)
                }
                label="Departure timezone"
              />
              <TimezoneSelect
                value={transportationForm.values.endTimezone}
                onChange={(value) =>
                  transportationForm.handleChange("endTimezone", value)
                }
                label="Arrival timezone"
              />
            </div>
          </FormSection>

          <FormSection title="Carrier details">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="unscheduled-transport-carrier"
                  className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1"
                >
                  Carrier
                </label>
                <input
                  type="text"
                  id="unscheduled-transport-carrier"
                  value={transportationForm.values.carrier}
                  onChange={(e) =>
                    transportationForm.handleChange("carrier", e.target.value)
                  }
                  className="input"
                  placeholder="e.g., United Airlines"
                />
              </div>
              <div>
                <label
                  htmlFor="unscheduled-transport-vehicle"
                  className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1"
                >
                  Flight/Train/Bus Number
                </label>
                <input
                  type="text"
                  id="unscheduled-transport-vehicle"
                  value={transportationForm.values.vehicleNumber}
                  onChange={(e) =>
                    transportationForm.handleChange(
                      "vehicleNumber",
                      e.target.value
                    )
                  }
                  className="input"
                  placeholder="e.g., UA123"
                />
              </div>
            </div>

            <BookingFields
              confirmationNumber={transportationForm.values.confirmationNumber}
              bookingUrl=""
              onConfirmationNumberChange={(value) =>
                transportationForm.handleChange("confirmationNumber", value)
              }
              onBookingUrlChange={() => {}}
              confirmationLabel="Confirmation Number"
              hideBookingUrl={true}
            />

            <CostCurrencyFields
              cost={transportationForm.values.cost}
              currency={transportationForm.values.currency}
              onCostChange={(value) =>
                transportationForm.handleChange("cost", value)
              }
              onCurrencyChange={(value) =>
                transportationForm.handleChange("currency", value)
              }
            />
          </FormSection>

          <FormSection title="Notes">
            <textarea
              id="unscheduled-transport-notes"
              value={transportationForm.values.notes}
              onChange={(e) =>
                transportationForm.handleChange("notes", e.target.value)
              }
              className="input"
              rows={3}
              placeholder="Additional notes…"
            />
          </FormSection>
        </form>
      </FormModal>

      {/* Items List */}
      <div className="space-y-4">
        {blocksLoading ? (
          <p className="text-sm text-gray-600 dark:text-dusk-400">Loading unscheduled items…</p>
        ) : totalCount === 0 ? (
          <EmptyState
            icon="note"
            message="Every item has a day"
            subMessage="Anything you add without a date or time shows up here."
          />
        ) : (
          <>
            {/* Activities Section */}
            {activeSection === "activity" &&
              (activities.length === 0 ? (
                <EmptyState
                  icon="activity"
                  message="No activities without a day"
                  subMessage="Activities with no date or time show up here."
                />
              ) : (
                activities.map((activity) => (
                  <div
                    key={activity.id}
                    className="bg-white dark:bg-dusk-800 rounded-lg shadow p-6"
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          {activity.category && (
                            <span className="text-xl">
                              {activityCategories.find(
                                (c) => c.name === activity.category
                              )?.emoji || <Icon name="place" size={24} />}
                            </span>
                          )}
                          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                            {activity.name}
                          </h3>
                          {activity.category && (
                            <span className="text-sm px-2 py-1 bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded">
                              {activity.category}
                            </span>
                          )}
                        </div>

                        {activity.description && (
                          <p className="text-gray-600 dark:text-dusk-400 mb-2">
                            {activity.description}
                          </p>
                        )}

                        <div className="space-y-2 text-sm text-gray-700 dark:text-dusk-300">
                          {activity.bookingReference && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Reference:</span>
                              <span>{activity.bookingReference}</span>
                            </div>
                          )}

                          {activity.bookingUrl && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Booking:</span>
                              <a
                                href={safeHref(activity.bookingUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline dark:text-blue-400"
                              >
                                View booking
                              </a>
                            </div>
                          )}

                          {activity.cost && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Cost:</span>
                              <span className="tabular-nums">
                                {formatCurrency(Number(activity.cost), activity.currency)}
                              </span>
                            </div>
                          )}

                          {activity.notes && (
                            <div className="mt-2">
                              <span className="font-medium">Notes:</span>
                              <p className="text-gray-600 dark:text-dusk-400 mt-1">
                                {activity.notes}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Linked entities display */}
                        <LinkedEntitiesDisplay
                          tripId={tripId}
                          entityType="ACTIVITY"
                          entityId={activity.id}
                          compact
                        />
                        {blockFor("activity", activity.id) && (
                          <ScheduleOnDay
                            tripId={tripId}
                            block={blockFor("activity", activity.id)!}
                            onScheduled={handleScheduled}
                          />
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditActivity(activity)}
                          className="p-2 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 transition-colors"
                          title="Edit activity"
                        >
                          <Icon name="edit" className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteActivity(activity.id)}
                          className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 dark:hover:text-red-400 transition-colors"
                          title="Delete activity"
                        >
                          <Icon name="delete" className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              ))}

            {/* Transportation Section */}
            {activeSection === "transportation" &&
              (transportation.length === 0 ? (
                <EmptyState
                  icon="transportation"
                  message="No transport without a day"
                  subMessage="Transport with no departure time shows up here."
                />
              ) : (
                transportation.map((transport) => (
                  <div
                    key={transport.id}
                    className="bg-white dark:bg-dusk-800 rounded-lg shadow p-6"
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                            {transportationTypeLabels[transport.type] ||
                              transport.type}
                          </h3>
                          <span className="text-sm px-2 py-1 bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200 rounded">
                            {transport.type}
                          </span>
                        </div>

                        <div className="space-y-2 text-sm text-gray-700 dark:text-dusk-300">
                          {(transport.fromLocationName ||
                            transport.fromLocation) && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">From:</span>
                              <span>
                                {transport.fromLocationName ||
                                  transport.fromLocation?.name}
                              </span>
                            </div>
                          )}

                          {(transport.toLocationName || transport.toLocation) && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">To:</span>
                              <span>
                                {transport.toLocationName ||
                                  transport.toLocation?.name}
                              </span>
                            </div>
                          )}

                          {transport.carrier && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Carrier:</span>
                              <span>{transport.carrier}</span>
                            </div>
                          )}

                          {transport.vehicleNumber && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Number:</span>
                              <span>{transport.vehicleNumber}</span>
                            </div>
                          )}

                          {transport.confirmationNumber && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Confirmation:</span>
                              <span>{transport.confirmationNumber}</span>
                            </div>
                          )}

                          {transport.cost && (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Cost:</span>
                              <span className="tabular-nums">
                                {formatCurrency(Number(transport.cost), transport.currency)}
                              </span>
                            </div>
                          )}

                          {transport.notes && (
                            <div className="mt-2">
                              <span className="font-medium">Notes:</span>
                              <p className="text-gray-600 dark:text-dusk-400 mt-1">
                                {transport.notes}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Linked entities display */}
                        <LinkedEntitiesDisplay
                          tripId={tripId}
                          entityType="TRANSPORTATION"
                          entityId={transport.id}
                          compact
                        />
                        {blockFor("transportation", transport.id) && (
                          <ScheduleOnDay
                            tripId={tripId}
                            block={blockFor("transportation", transport.id)!}
                            onScheduled={handleScheduled}
                          />
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditTransportation(transport)}
                          className="p-2 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 transition-colors"
                          title="Edit transport"
                        >
                          <Icon name="edit" className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              ))}

            {/* Everything else with no day yet: custom items, meals, journal entries, expenses */}
            {activeSection === "other" &&
              (otherBlocks.length === 0 ? (
                <EmptyState
                  icon="note"
                  message="Nothing else without a day"
                  subMessage="Custom items, meals, journal entries and expenses with no day show up here."
                />
              ) : (
                otherBlocks.map((block) => {
                  const title = unscheduledTitle(block);
                  return (
                    <div
                      key={block.key}
                      className="bg-white dark:bg-dusk-800 rounded-lg shadow p-6"
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="eyebrow">{OTHER_KIND_LABELS[block.entityType]}</span>
                          </div>
                          <h3 className="text-lg font-semibold text-gray-900 dark:text-white break-words">
                            {title}
                          </h3>
                          {block.subtitle && (
                            <p className="text-sm text-gray-600 dark:text-dusk-400">{block.subtitle}</p>
                          )}
                          <ScheduleOnDay tripId={tripId} block={block} onScheduled={handleScheduled} />
                        </div>
                        <Link
                          to={tripLinks.itemUrl(tripId, { type: block.entityType, id: block.entityId })}
                          aria-label={`Open ${title}`}
                          className="flex-shrink-0 inline-flex items-center min-h-[44px] px-2 text-sm font-medium text-primary-600 dark:text-teal-300 hover:underline"
                        >
                          Open
                        </Link>
                      </div>
                    </div>
                  );
                })
              ))}
          </>
        )}
      </div>
    </div>
  );
}
