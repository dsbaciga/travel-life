import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import entityLinkService from '../../services/entityLink.service';
import expenseService from '../../services/expense.service';
import checklistService from '../../services/checklist.service';
import locationService from '../../services/location.service';
import tripService from '../../services/trip.service';
import { usePlaces, useInvalidatePlaces } from '../../hooks/usePlaces';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useTripEditAccess } from '../../hooks/useTripEditAccess';
import { formatCurrency } from '../../utils/formatCurrency';
import { todayDateOnly } from '../../utils/settlement';
import { tripLinks } from '../../utils/tripLinks';
import { describeAutoCheckResult, tripCountsForChecklists } from '../../utils/tripWrapUp';
import { TripStatus, type Trip } from '../../types/trip';
import type { SettlementFormValues } from '../../utils/settlement';
import { getApiErrorMessage } from '../../lib/errors';
import Notice from '../ui/Notice';
import StarRating from '../ui/StarRating';
import SettlementFormModal from '../SettlementFormModal';

const PhotoActivityAutoLinkModal = lazy(() => import('../PhotoActivityAutoLinkModal'));
const AlbumSuggestions = lazy(() => import('../AlbumSuggestions'));

export interface WrapUpStepProps {
  trip: Trip;
  /** The step's work was applied: the flow marks it done and offers "Next". */
  onDone: () => void;
  isDone: boolean;
}

const headingClass = 'font-display text-lg font-semibold text-charcoal dark:text-white';
const bodyClass = 'text-sm text-slate dark:text-dusk-300';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Step 1: link photos to the activities they were taken during, reviewing the matches first. */
export function PhotosStep({ trip, onDone, isDone }: WrapUpStepProps) {
  const [reviewing, setReviewing] = useState(false);
  const { data } = useQuery({
    queryKey: ['wrapUp', 'photoSuggestionsLive', trip.id],
    queryFn: () => entityLinkService.getPhotoActivitySuggestions(trip.id),
    staleTime: 0,
    gcTime: 0,
  });
  const matched = data?.summary.matchedPhotos;
  return (
    <div className="space-y-3">
      <h3 className={headingClass}>Link photos to activities</h3>
      <p className={bodyClass}>
        {matched !== undefined && matched > 0
          ? `${plural(matched, 'photo fits', 'photos fit')} an activity by the time it was taken.`
          : 'Photos are matched to activities by the time they were taken.'}{' '}
        You review every match before anything is linked.
      </p>
      {isDone && <Notice tone="success">Photos linked.</Notice>}
      <button type="button" className="btn btn-primary" onClick={() => setReviewing(true)}>
        {isDone ? 'Review more matches' : 'Review matches'}
      </button>
      {reviewing && (
        <Suspense fallback={null}>
          <PhotoActivityAutoLinkModal
            isOpen
            onClose={() => setReviewing(false)}
            tripId={trip.id}
            tripTimezone={trip.timezone}
            onLinked={onDone}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Step 2: the existing album suggestions list, as it appears in the Photos view. */
export function AlbumsStep({ trip, onDone, isDone }: WrapUpStepProps) {
  return (
    <div className="space-y-3">
      <h3 className={headingClass}>Turn photos into albums</h3>
      <p className={bodyClass}>
        Photos are grouped by day and by place. Open the list, then create the albums you want or
        dismiss the rest.
      </p>
      {isDone && <Notice tone="success">Album created.</Notice>}
      <Suspense fallback={null}>
        <AlbumSuggestions tripId={trip.id} onAlbumCreated={onDone} />
      </Suspense>
    </div>
  );
}

const INITIAL_PLACES = 12;

/** Step 3: rate the places, 1 to 5 stars, each saved as soon as it is chosen. */
export function RatingsStep({ trip, onDone }: WrapUpStepProps) {
  const { data: places = [] } = usePlaces(trip.id);
  const invalidatePlaces = useInvalidatePlaces(trip.id);
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [showAll, setShowAll] = useState(false);
  // Places that were unrated when the step opened stay listed while they are rated.
  const [listed] = useState(() => new Set(places.filter((p) => p.rating == null).map((p) => p.id)));

  const rows = places
    .filter((p) => listed.has(p.id))
    .sort((a, b) => (a.visitDatetime ?? '￿').localeCompare(b.visitDatetime ?? '￿') || a.name.localeCompare(b.name));
  const visible = showAll ? rows : rows.slice(0, INITIAL_PLACES);

  const rate = async (placeId: number, value: number) => {
    const previous = ratings[placeId];
    setRatings((r) => ({ ...r, [placeId]: value }));
    try {
      await locationService.updateLocation(placeId, { rating: value });
      invalidatePlaces();
      onDone();
    } catch (err) {
      setRatings((r) => {
        const next = { ...r };
        if (previous === undefined) delete next[placeId];
        else next[placeId] = previous;
        return next;
      });
      toast.error(getApiErrorMessage(err, "Couldn't save the rating. Try again."));
    }
  };

  return (
    <div className="space-y-3">
      <h3 className={headingClass}>Rate the places you visited</h3>
      <p className={bodyClass}>
        Only you see your ratings. Skip any place you do not want to rate; you can change a rating
        later when you edit the place.
      </p>
      <ul className="divide-y divide-gray-100 dark:divide-dusk-700">
        {visible.map((place) => (
          <li key={place.id} className="py-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p id={`wrap-up-place-${place.id}`} className="truncate font-medium text-charcoal dark:text-white">
                {place.name}
              </p>
              {place.city && <p className="truncate text-xs text-slate dark:text-dusk-400">{place.city}</p>}
            </div>
            <StarRating
              value={ratings[place.id] ?? 0}
              onChange={(value) => void rate(place.id, value)}
              labelledBy={`wrap-up-place-${place.id}`}
            />
          </li>
        ))}
      </ul>
      {!showAll && rows.length > INITIAL_PLACES && (
        <button type="button" className="btn-link-sm" onClick={() => setShowAll(true)}>
          Show all {rows.length} places
        </button>
      )}
    </div>
  );
}

/** Step 4: who owes whom, with the existing "Record payment" form. */
export function SettleStep({ trip, onDone }: WrapUpStepProps) {
  const queryClient = useQueryClient();
  const { canEdit } = useTripEditAccess(trip.id);
  const [form, setForm] = useState<SettlementFormValues | null>(null);
  const { data } = useQuery({
    queryKey: ['settle-up', trip.id],
    queryFn: () => expenseService.getSettleUp(trip.id),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['settle-up', trip.id] });
    void queryClient.invalidateQueries({ queryKey: ['settlements', trip.id] });
    onDone();
  };
  const money = (amount: number) => formatCurrency(amount, data?.currency);
  return (
    <div className="space-y-3">
      <h3 className={headingClass}>Settle up</h3>
      <p className={bodyClass}>
        Split expenses only{data ? `, in ${data.currency}` : ''}. Recording a payment here only logs
        that it happened; no money moves.
      </p>
      {data && data.transfers.length === 0 ? (
        <Notice tone="success">Everyone is settled up.</Notice>
      ) : (
        <ul className="space-y-2">
          {data?.transfers.map((transfer) => (
            <li
              key={`${transfer.from}-${transfer.to}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-charcoal dark:text-warm-gray"
            >
              <span>
                <span className="font-medium">{transfer.fromLabel}</span> pays{' '}
                <span className="font-medium">{transfer.toLabel}</span>{' '}
                <span className="tabular-nums">{money(transfer.amount)}</span>
              </span>
              {canEdit && (
                <button
                  type="button"
                  className="btn-link-sm"
                  aria-label={`Record payment from ${transfer.fromLabel} to ${transfer.toLabel}`}
                  onClick={() =>
                    setForm({
                      from: transfer.from,
                      to: transfer.to,
                      amount: String(transfer.amount),
                      currency: data.currency,
                      date: todayDateOnly(),
                      notes: '',
                    })
                  }
                >
                  Record payment
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {form && (
        <SettlementFormModal
          tripId={trip.id}
          isOpen
          onClose={() => setForm(null)}
          onSaved={refresh}
          initial={form}
        />
      )}
    </div>
  );
}

/** Step 5: the Checklists page's "Sync default lists from trips", worded for what it does. */
export function ChecklistsStep({ trip, onDone, isDone }: WrapUpStepProps) {
  const { isSubmitting, run } = useSubmitLock();
  const counted = tripCountsForChecklists(trip.status);
  const handleRun = () =>
    run(async () => {
      try {
        const result = await checklistService.autoCheckFromTrips();
        toast.success(describeAutoCheckResult(result));
        onDone();
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't update your checklists. Try again."));
      }
    });
  return (
    <div className="space-y-3">
      <h3 className={headingClass}>Update your travel checklists</h3>
      <p className={bodyClass}>
        This ticks off the airports, countries, cities and US states you have visited on your default
        lists, and adds any airports from your flights that are missing. It reads all your Completed
        and In Progress trips, not only this one.
      </p>
      {!counted && (
        <Notice tone="warning">
          This trip is {trip.status}, so it is not counted yet. Mark it Completed in the last step,
          then run this from the Checklists page, or run it now for your other trips.
        </Notice>
      )}
      {isDone && <Notice tone="success">Checklists updated.</Notice>}
      <button type="button" className="btn btn-primary" onClick={handleRun} disabled={isSubmitting}>
        {isSubmitting ? 'Updating…' : 'Update my checklists'}
      </button>
    </div>
  );
}

/** Step 6: offer Completed (never set silently) and a way into the journal. */
export function FinishStep({ trip }: WrapUpStepProps) {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitLock();
  const [status, setStatus] = useState(trip.status);
  const handleComplete = () =>
    run(async () => {
      try {
        await tripService.updateTrip(trip.id, { status: TripStatus.COMPLETED });
        setStatus(TripStatus.COMPLETED);
        void queryClient.invalidateQueries({ queryKey: ['trip', trip.id] });
        void queryClient.invalidateQueries({ queryKey: ['trips'] });
        toast.success('Trip marked as Completed');
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't update the trip. Try again."));
      }
    });
  return (
    <div className="space-y-3">
      <h3 className={headingClass}>Finish up</h3>
      {status === TripStatus.COMPLETED ? (
        <p className={bodyClass}>This trip is marked as Completed.</p>
      ) : (
        <Notice tone="info" title={`This trip is still marked ${status}.`}>
          Mark it Completed so it counts in your stats and checklists. Nothing changes unless you
          choose it.
          <div className="mt-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleComplete} disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Mark as Completed'}
            </button>
          </div>
        </Notice>
      )}
      <p className={bodyClass}>Write down what you remember while it is fresh.</p>
      <Link to={tripLinks.lensUrl(trip.id, 'journal')} className="btn btn-secondary inline-flex">
        Open the journal
      </Link>
    </div>
  );
}
