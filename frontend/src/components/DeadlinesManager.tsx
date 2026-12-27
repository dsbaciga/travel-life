import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import bookingDeadlineService from "../services/bookingDeadline.service";
import lodgingService from "../services/lodging.service";
import transportationService from "../services/transportation.service";
import activityService from "../services/activity.service";
import {
  DEADLINE_KINDS,
  DEADLINE_KIND_LABELS,
  type BookingDeadline,
  type DeadlineEntityType,
  type DeadlineKind,
} from "../types/bookingDeadline";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { useTimezoneResolver } from "../hooks/useTimezoneResolver";
import {
  convertDateTimeLocalToISO,
  formatDateTimeInTimezone,
} from "../utils/timezone";
import EmptyState from "./EmptyState";
import LoadingSpinner from "./LoadingSpinner";

/**
 * DeadlinesManager - cancellation cutoffs, check-in windows and payment due
 * dates, usually attached to a lodging, transportation or activity booking.
 *
 * A deadline does not have to be attached to anything: the user can keep track
 * of a due date that is not part of the plan ("renew passport") by leaving the
 * booking blank and giving it a title.
 *
 * A deadline is entered and shown in the booking's own timezone (falling back
 * to the trip's, then the user's), because "free cancellation until 6 PM" means
 * 6 PM at the hotel, not on the viewer's clock.
 */
interface DeadlinesManagerProps {
  tripId: number;
  tripTimezone?: string | null;
  onUpdate?: () => void;
}

interface BookingOption {
  key: string;
  entityType: DeadlineEntityType;
  entityId: number;
  label: string;
  timezone: string | null;
}

interface FormState {
  /** `lodging:7` etc., or "" for a deadline that is not attached to a booking. */
  booking: string;
  /** Names a deadline with no booking. */
  title: string;
  kind: DeadlineKind;
  dueAt: string;
  note: string;
}

const EMPTY_FORM: FormState = { booking: "", title: "", kind: "cancellation", dueAt: "", note: "" };

/** What a deadline is called in lists and prompts: its own title, else what kind it is. */
const deadlineName = (d: { title: string | null; kind: DeadlineKind }): string =>
  d.title?.trim() || DEADLINE_KIND_LABELS[d.kind];

export default function DeadlinesManager({ tripId, tripTimezone, onUpdate }: DeadlinesManagerProps) {
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  const { data: deadlines = [], isLoading } = useQuery({
    queryKey: ["deadlines", "trip", tripId],
    queryFn: () => bookingDeadlineService.getDeadlinesByTrip(tripId),
  });
  const { data: lodging = [] } = useQuery({
    queryKey: ["lodging", tripId],
    queryFn: () => lodgingService.getLodgingByTrip(tripId),
  });
  const { data: transportation = [] } = useQuery({
    queryKey: ["transportation", tripId],
    queryFn: () => transportationService.getTransportationByTrip(tripId),
  });
  const { data: activities = [] } = useQuery({
    queryKey: ["activities", tripId],
    queryFn: () => activityService.getActivitiesByTrip(tripId),
  });

  const bookings = useMemo<BookingOption[]>(
    () => [
      ...lodging.map((l) => ({
        key: `lodging:${l.id}`,
        entityType: "lodging" as const,
        entityId: l.id,
        label: `Stay: ${l.name}`,
        timezone: l.timezone ?? null,
      })),
      ...transportation.map((t) => ({
        key: `transportation:${t.id}`,
        entityType: "transportation" as const,
        entityId: t.id,
        label: `Transport: ${t.type}${t.carrier ? ` (${t.carrier})` : ""}`,
        timezone: t.startTimezone ?? null,
      })),
      ...activities.map((a) => ({
        key: `activity:${a.id}`,
        entityType: "activity" as const,
        entityId: a.id,
        label: `Activity: ${a.name}`,
        timezone: a.timezone ?? null,
      })),
    ],
    [lodging, transportation, activities]
  );
  const bookingByKey = useMemo(() => new Map(bookings.map((b) => [b.key, b])), [bookings]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["deadlines"] });
    queryClient.invalidateQueries({ queryKey: ["tripValidation", tripId] });
    onUpdate?.();
  };

  const targetOf = (d: BookingDeadline) =>
    d.entityType && d.entityId !== null ? bookingByKey.get(`${d.entityType}:${d.entityId}`) : undefined;

  const closeForm = () => {
    setShowForm(false);
    setForm(EMPTY_FORM);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    // No booking chosen is allowed: that is a deadline tracked against the trip alone.
    const booking = form.booking ? bookingByKey.get(form.booking) : undefined;
    if (form.booking && !booking) {
      toast.error("That booking is no longer available");
      return;
    }
    if (!form.dueAt) {
      toast.error("Choose a due date");
      return;
    }
    if (!booking && !form.title.trim()) {
      toast.error("Give the deadline a title");
      return;
    }
    setIsSaving(true);
    try {
      const tz = resolveTz(booking?.timezone, tripTimezone);
      await bookingDeadlineService.createDeadline(tripId, {
        ...(booking && { entityType: booking.entityType, entityId: booking.entityId }),
        ...(!booking && { title: form.title.trim() }),
        kind: form.kind,
        dueAt: convertDateTimeLocalToISO(form.dueAt, tz),
        note: form.note.trim() || null,
      });
      toast.success("Deadline added");
      closeForm();
      refresh();
    } catch {
      toast.error("Couldn't add deadline. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const toggleDismissed = async (d: BookingDeadline) => {
    try {
      await bookingDeadlineService.updateDeadline(tripId, d.id, { dismissed: !d.dismissedAt });
      refresh();
    } catch {
      toast.error("Couldn't update deadline. Try again.");
    }
  };

  const handleDelete = async (d: BookingDeadline) => {
    const confirmed = await confirm({
      title: "Delete deadline",
      message: `"${deadlineName(d)}" is deleted. You can't undo this.`,
      confirmLabel: "Delete deadline",
      variant: "danger",
    });
    if (!confirmed) return;
    try {
      await bookingDeadlineService.deleteDeadline(tripId, d.id);
      toast.success("Deadline deleted");
      refresh();
    } catch {
      toast.error("Couldn't delete deadline. Try again.");
    }
  };

  const now = Date.now();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-charcoal dark:text-white">Deadlines</h2>
          <p className="text-sm text-slate dark:text-dusk-400">
            Cancellation cutoffs, check-in windows, payment dates, or anything else you want to keep track of
          </p>
        </div>
        {/* An empty list has its own Add deadline button. */}
        {(showForm || deadlines.length > 0) && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => (showForm ? closeForm() : setShowForm(true))}
          >
            {showForm ? "Cancel" : "Add deadline"}
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="mb-6 space-y-4 rounded-xl border border-gray-200 dark:border-dusk-700 p-4">
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="deadline-booking">Booking (optional)</label>
            <select
              id="deadline-booking"
              className="input w-full"
              value={form.booking}
              onChange={(e) => setForm({ ...form, booking: e.target.value })}
            >
              <option value="">Not attached to a booking</option>
              {bookings.map((b) => (
                <option key={b.key} value={b.key}>{b.label}</option>
              ))}
            </select>
            {!form.booking && (
              <p className="mt-1 text-xs text-gray-500 dark:text-dusk-400">
                For something you want to keep track of that is not part of the plan.
              </p>
            )}
          </div>
          {!form.booking && (
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="deadline-title">Title</label>
              <input
                id="deadline-title"
                className="input w-full"
                maxLength={200}
                placeholder="e.g. Renew passport"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="deadline-kind">Type</label>
              <select
                id="deadline-kind"
                className="input w-full"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as DeadlineKind })}
              >
                {DEADLINE_KINDS.map((k) => (
                  <option key={k} value={k}>{DEADLINE_KIND_LABELS[k]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="deadline-due">
                {form.booking ? "Due (local time at the booking)" : "Due"}
              </label>
              <input
                id="deadline-due"
                type="datetime-local"
                className="input w-full"
                value={form.dueAt}
                onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="deadline-note">Note (optional)</label>
            <input
              id="deadline-note"
              className="input w-full"
              maxLength={500}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" className="btn-secondary" onClick={closeForm} disabled={isSaving}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={isSaving}>
              {isSaving ? "Saving…" : "Save deadline"}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner label="Loading deadlines…" />
        </div>
      ) : deadlines.length === 0 ? (
        <EmptyState
          icon="alarm"
          message="No deadlines yet"
          subMessage="Track free-cancellation cutoffs, check-in windows and payment dates."
          actionLabel="Add deadline"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <ul className="space-y-3">
          {deadlines.map((d) => {
            const target = targetOf(d);
            const overdue = !d.dismissedAt && new Date(d.dueAt).getTime() < now;
            return (
              <li
                key={d.id}
                className={`flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4 rounded-xl border p-4 ${
                  overdue
                    ? "border-red-300 dark:border-red-500/40"
                    : "border-gray-200 dark:border-dusk-700"
                }`}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 dark:text-white">
                    {deadlineName(d)}
                    {overdue && <span className="ml-2 text-sm text-red-600 dark:text-red-400">Overdue</span>}
                    {d.dismissedAt && (
                      <span className="ml-2 text-sm font-medium text-gray-600 dark:text-dusk-300">Done</span>
                    )}
                  </p>
                  <div className={d.dismissedAt ? "opacity-60" : undefined}>
                    <p className="text-sm text-gray-600 dark:text-dusk-400">
                      {d.entityType ? (target?.label ?? "Booking") : DEADLINE_KIND_LABELS[d.kind]} ·{" "}
                      {formatDateTimeInTimezone(d.dueAt, resolveTz(target?.timezone, tripTimezone))}
                    </p>
                    {d.note && <p className="text-sm text-gray-500 dark:text-dusk-400">{d.note}</p>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-3 text-sm">
                  <button
                    type="button"
                    onClick={() => toggleDismissed(d)}
                    className="inline-flex items-center min-h-[44px] sm:min-h-0 px-3 sm:px-1 rounded text-primary-600 dark:text-gold hover:underline focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50"
                  >
                    {d.dismissedAt ? "Reopen" : "Mark done"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(d)}
                    className="inline-flex items-center min-h-[44px] sm:min-h-0 px-3 sm:px-1 rounded text-red-600 dark:text-red-400 hover:underline focus-visible:ring-2 focus-visible:ring-red-500/50"
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialogComponent />
    </div>
  );
}
