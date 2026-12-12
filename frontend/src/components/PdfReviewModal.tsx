import { useState, useEffect, useRef, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import toast from 'react-hot-toast';
import Modal from './Modal';
import Notice from './ui/Notice';
import LoadingSpinner from './LoadingSpinner';
import PdfReviewItem, { type ReviewItemState } from './PdfReviewItem';
import { usePdfImportPolling } from '../hooks/usePdfImportPolling';
import { useSubmitLock } from '../hooks/useSubmitLock';
import pdfImportService from '../services/pdfImport.service';
import tripService from '../services/trip.service';
import invalidateTripItems from '../lib/invalidateTripItems';
import { getApiErrorMessage } from '../lib/errors';
import type { AcceptAllRequest, PendingEntity } from '../types/pdfImport';
import { buildTripDayUrl } from '../utils/tripLinks';
import {
  pickDefaultTripId,
  summariseAccept,
  validateNewTrip,
  type NewTripDraft,
} from '../utils/pdfImportReview';

interface Props {
  isOpen: boolean;
  importId: number;
  onClose: () => void;
  onComplete: () => void;
}

const FIELD_CLASSES =
  'w-full rounded-lg border border-stone-300 dark:border-dusk-600 bg-white dark:bg-dusk-800 text-stone-700 dark:text-dusk-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500';

type TripChoice = number | 'new' | undefined;

export default function PdfReviewModal({ isOpen, importId, onClose, onComplete }: Props) {
  const queryClient = useQueryClient();
  const { data: importData, timedOut } = usePdfImportPolling(importId);
  const { isSubmitting, run } = useSubmitLock();
  const [entities, setEntities] = useState<PendingEntity[]>([]);
  const [edits, setEdits] = useState<Record<number, Record<string, unknown>>>({});
  const [states, setStates] = useState<Record<number, ReviewItemState>>({});
  const [tripChoice, setTripChoice] = useState<TripChoice>();
  const [draft, setDraft] = useState<NewTripDraft>({ title: '', startDate: '', endDate: '' });
  const [draftError, setDraftError] = useState<string | null>(null);
  const [addedTrip, setAddedTrip] = useState<{ id: number; message: string } | null>(null);
  const [reparsing, setReparsing] = useState(false);
  const [entitiesLoaded, setEntitiesLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // A trip this review made: it is not in the loaded list until the list is fetched again.
  const [createdTripId, setCreatedTripId] = useState<number | null>(null);
  // Guard: prevents reloading entity list mid-review (e.g. on window focus refetch)
  const entitiesLoadedRef = useRef(false);

  // Every trip, archived or not, so a trip the booking was matched to is always in the list.
  const { data: tripsData } = useQuery({
    queryKey: ['trips', 'pdfReview'],
    queryFn: () => tripService.getTrips({ archived: 'all', limit: 200 }),
  });

  const trips = tripsData?.trips ?? [];
  // A chosen trip that is not in the list (not loaded yet, or not one the user can add to) is no choice.
  const choice: TripChoice =
    typeof tripChoice === 'number' &&
    tripChoice !== createdTripId &&
    !trips.some((trip: { id: number }) => trip.id === tripChoice)
      ? undefined
      : tripChoice;

  const loadEntities = useCallback(() => {
    setLoadFailed(false);
    pdfImportService
      .getPendingEntities({ pdfImportId: importId, status: 'PENDING' })
      .then((data) => {
        setEntities(data);
        setEntitiesLoaded(true);
        setTripChoice(pickDefaultTripId(data));
      })
      .catch(() => {
        entitiesLoadedRef.current = false;
        setLoadFailed(true);
      });
  }, [importId]);

  // Load entities once parsed — guarded so mid-review refetches don't reset progress
  useEffect(() => {
    if (importData?.status === 'PARSED' && !entitiesLoadedRef.current) {
      entitiesLoadedRef.current = true;
      loadEntities();
    }
  }, [importData?.status, loadEntities]);

  const dataOf = (entity: PendingEntity) => edits[entity.id] ?? (entity.parsedData as Record<string, unknown>);
  const stateOf = (id: number): ReviewItemState => states[id] ?? { kind: 'pending' };
  const open = entities.filter((e) => {
    const kind = stateOf(e.id).kind;
    return kind === 'pending' || kind === 'failed';
  });
  const anyMatched = entities.some((e) => e.matchedTripId != null);
  const canChooseTrip = choice !== undefined;

  const chooseNewTrip = async () => {
    setTripChoice('new');
    setDraftError(null);
    try {
      const suggestion = await pdfImportService.getTripSuggestion(importId);
      // Only fields the user left empty: a suggestion never overwrites what they typed.
      setDraft((prev) => ({
        title: prev.title || suggestion.title,
        startDate: prev.startDate || (suggestion.startDate ?? ''),
        endDate: prev.endDate || (suggestion.endDate ?? ''),
      }));
    } catch {
      // The form still works, just empty.
    }
  };

  /** Adds these items to the chosen trip (or a new one) and records what happened to each. */
  const addItems = (ids: number[]) =>
    run(async () => {
      if (choice === undefined) {
        toast.error('Choose a trip first.');
        return;
      }
      const body: AcceptAllRequest = {
        items: ids.map((id) => ({ id, overrides: edits[id] })),
      };
      if (choice === 'new') {
        const problem = validateNewTrip(draft);
        if (problem) {
          setDraftError(problem);
          return;
        }
        body.newTrip = { title: draft.title.trim(), startDate: draft.startDate, endDate: draft.endDate };
      } else {
        body.tripId = choice;
      }
      setDraftError(null);

      try {
        const result = await pdfImportService.acceptAll(importId, body);
        setStates((prev) => {
          const next = { ...prev };
          for (const item of result.results) {
            if (item.status === 'accepted' || item.status === 'already_accepted') next[item.id] = { kind: 'accepted' };
            else if (item.status === 'failed') {
              next[item.id] = { kind: 'failed', message: item.error ?? "Couldn't add this. Try again." };
            }
          }
          return next;
        });
        queryClient.invalidateQueries({ queryKey: ['pendingCount'] });
        queryClient.invalidateQueries({ queryKey: ['pendingEntities'] });
        if (result.tripId !== null) {
          // A trip made from this import is now a normal one: later adds go into it.
          if (result.tripCreated) {
            setCreatedTripId(result.tripId);
            setTripChoice(result.tripId);
            queryClient.invalidateQueries({ queryKey: ['trips'] });
          }
          await invalidateTripItems(queryClient, result.tripId);
          queryClient.invalidateQueries({ queryKey: ['trip', result.tripId] });
          if (result.accepted > 0) {
            const title = result.tripCreated
              ? draft.title.trim()
              : trips.find((trip: { id: number; title: string }) => trip.id === result.tripId)?.title;
            setAddedTrip({ id: result.tripId, message: summariseAccept(result, title) });
          }
        } else if (result.failed > 0) {
          toast.error('Nothing was added, and no trip was created. Fix the items marked below and try again.');
        }
      } catch (err: unknown) {
        toast.error(getApiErrorMessage(err, "Couldn't add these. Try again."));
        if (choice === 'new') {
          // The server may have made the trip before the reply was lost: look again before a retry
          // could make a second one.
          try {
            const pending = await pdfImportService.getPendingEntities({ pdfImportId: importId, status: 'PENDING' });
            queryClient.invalidateQueries({ queryKey: ['trips'] });
            setEntities(pending);
            if (pending.length !== entities.length) setTripChoice(pickDefaultTripId(pending));
          } catch {
            // Nothing more to do; the next attempt reports its own error.
          }
        }
      }
    });

  const handleReject = (id: number) =>
    run(async () => {
      try {
        await pdfImportService.rejectPendingEntity(id);
        setStates((prev) => ({ ...prev, [id]: { kind: 'rejected' } }));
        queryClient.invalidateQueries({ queryKey: ['pendingCount'] });
      } catch {
        toast.error("Couldn't dismiss that. Try again.");
      }
    });

  const handleReparse = async () => {
    setReparsing(true);
    try {
      await pdfImportService.reparseImport(importId);
      // Reset review state so entities reload after reparse
      entitiesLoadedRef.current = false;
      setEntitiesLoaded(false);
      setEntities([]);
      setEdits({});
      setStates({});
      setAddedTrip(null);
      setTripChoice(undefined);
      setCreatedTripId(null);
      setLoadFailed(false);
      queryClient.invalidateQueries({ queryKey: ['pdfImport', importId] });
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Couldn't reparse. Try again."));
    } finally {
      setReparsing(false);
    }
  };

  // Polling timed out without reaching a terminal status — background job likely crashed
  if (timedOut && importData && (importData.status === 'UPLOADED' || importData.status === 'PARSING')) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Processing timed out" maxWidth="md">
        <div className="py-4 space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">
            Reading this has taken longer than expected and may have stalled.
          </p>
          <p className="text-sm text-stone-600 dark:text-dusk-400">
            You can try parsing again or close this dialog.
          </p>
        </div>
        <div className="mt-4 flex gap-3 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-dusk-600 rounded-lg text-stone-700 dark:text-dusk-300 hover:bg-stone-50 dark:hover:bg-dusk-700"
          >
            Close
          </button>
          <button
            onClick={handleReparse}
            disabled={reparsing}
            className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50"
          >
            {reparsing ? 'Starting…' : 'Try again'}
          </button>
        </div>
      </Modal>
    );
  }

  // Status: PARSING or UPLOADED
  if (!importData || importData.status === 'UPLOADED' || importData.status === 'PARSING') {
    const ahead = importData?.queuePosition ?? 0;
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Reading your booking" maxWidth="md">
        <div className="flex flex-col items-center py-8 gap-4">
          <LoadingSpinner />
          <p className="text-sm text-stone-600 dark:text-dusk-400">
            {ahead > 0
              ? `Waiting for ${ahead} ${ahead === 1 ? 'import' : 'imports'} ahead of this one…`
              : 'Reading the travel details…'}
          </p>
        </div>
      </Modal>
    );
  }

  // Status: PARSE_FAILED
  if (importData.status === 'PARSE_FAILED') {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Couldn't read this booking" maxWidth="md">
        <div className="py-4 space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">
            {importData.errorMessage || "Couldn't read any bookings from this. Try again."}
          </p>
          <p className="text-sm text-stone-600 dark:text-dusk-400">
            You can try parsing again or close this dialog.
          </p>
        </div>
        <div className="mt-4 flex gap-3 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-dusk-600 rounded-lg text-stone-700 dark:text-dusk-300 hover:bg-stone-50 dark:hover:bg-dusk-700"
          >
            Close
          </button>
          <button
            onClick={handleReparse}
            disabled={reparsing}
            className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50"
          >
            {reparsing ? 'Starting…' : 'Try again'}
          </button>
        </div>
      </Modal>
    );
  }

  // Status: NO_ENTITIES
  if (importData.status === 'NO_ENTITIES') {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="No bookings found" maxWidth="md">
        <div className="py-4">
          <p className="text-sm text-stone-600 dark:text-dusk-400">
            We didn't find any bookings in this. It may not be a booking confirmation.
          </p>
        </div>
        <div className="mt-4 flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg">
            Close
          </button>
        </div>
      </Modal>
    );
  }

  // Status: PARSED, and everything in it was already accepted or rejected
  if (entitiesLoaded && entities.length === 0) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Nothing left to review" maxWidth="md">
        <div className="py-4">
          <p className="text-sm text-stone-600 dark:text-dusk-400">
            Every booking from this import has already been added or dismissed.
          </p>
        </div>
        <div className="mt-4 flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg">
            Close
          </button>
        </div>
      </Modal>
    );
  }

  // Status: PARSED, and the list of bookings could not be loaded
  if (loadFailed) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Couldn't load the bookings" maxWidth="md">
        <div className="py-4">
          <p className="text-sm text-red-600 dark:text-red-400">
            We couldn't load what was found in this. Check your connection and try again.
          </p>
        </div>
        <div className="mt-4 flex gap-3 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-dusk-600 rounded-lg text-stone-700 dark:text-dusk-300 hover:bg-stone-50 dark:hover:bg-dusk-700"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              entitiesLoadedRef.current = true;
              loadEntities();
            }}
            className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
          >
            Try again
          </button>
        </div>
      </Modal>
    );
  }

  // Status: PARSED but no entities loaded yet
  if (entities.length === 0) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Review bookings" maxWidth="lg">
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      </Modal>
    );
  }

  const allSettled = open.length === 0;
  const openIds = open.map((entity) => entity.id);

  return (
    <Modal isOpen={isOpen} onClose={allSettled ? onComplete : onClose} title="Review bookings" maxWidth="lg">
      <p className="text-sm text-stone-600 dark:text-dusk-400 mb-4">
        Check what we found, fix anything that is off, then add it to a trip.
      </p>

      {/* One trip for everything */}
      <div className="mb-4">
        <label htmlFor="import-review-trip" className="block text-sm font-medium text-stone-700 dark:text-dusk-300 mb-1">
          Add to trip
        </label>
        <select
          id="import-review-trip"
          value={choice ?? ''}
          disabled={isSubmitting}
          onChange={(e) => {
            const value = e.target.value;
            if (value === 'new') void chooseNewTrip();
            else setTripChoice(value ? parseInt(value, 10) : undefined);
          }}
          className={FIELD_CLASSES}
        >
          <option value="">Select a trip</option>
          {trips.map((trip: { id: number; title: string }) => (
            <option key={trip.id} value={trip.id}>{trip.title}</option>
          ))}
          <option value="new">New trip from this…</option>
        </select>

        {!anyMatched && choice !== 'new' && (
          <Notice tone="info" className="mt-2">
            <p>None of your trips cover these dates.</p>
            <button
              type="button"
              onClick={() => void chooseNewTrip()}
              className="mt-1 text-sm font-semibold text-primary-600 dark:text-gold hover:underline"
            >
              Create a trip from this
            </button>
          </Notice>
        )}

        {choice === 'new' && (
          <fieldset className="mt-3 space-y-3 rounded-lg border border-stone-200 dark:border-dusk-700 p-3">
            <legend className="px-1 text-sm font-medium text-stone-700 dark:text-dusk-300">New trip</legend>
            <div>
              <label htmlFor="import-review-title" className="block text-xs font-medium text-stone-600 dark:text-dusk-400 mb-1">Title</label>
              <input
                id="import-review-title"
                type="text"
                value={draft.title}
                maxLength={500}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className={FIELD_CLASSES}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="import-review-start" className="block text-xs font-medium text-stone-600 dark:text-dusk-400 mb-1">Starts</label>
                <input
                  id="import-review-start"
                  type="date"
                  value={draft.startDate}
                  onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                  className={FIELD_CLASSES}
                />
              </div>
              <div>
                <label htmlFor="import-review-end" className="block text-xs font-medium text-stone-600 dark:text-dusk-400 mb-1">Ends</label>
                <input
                  id="import-review-end"
                  type="date"
                  value={draft.endDate}
                  min={draft.startDate || undefined}
                  onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                  className={FIELD_CLASSES}
                />
              </div>
            </div>
            {draftError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">{draftError}</p>
            )}
          </fieldset>
        )}

        {trips.length === 0 && choice !== 'new' && (
          <p className="mt-2 text-sm text-stone-500 dark:text-dusk-400">
            No trips yet. You can also{' '}
            <Link to="/trips/new" className="text-amber-600 hover:underline" onClick={onClose}>
              create one by hand
            </Link>
            .
          </p>
        )}
      </div>

      {/* Every booking found, in one list */}
      <ul className="space-y-3 mb-4 max-h-[50vh] overflow-y-auto" aria-label="Bookings found">
        {entities.map((entity) => (
          <PdfReviewItem
            key={entity.id}
            entity={entity}
            data={dataOf(entity)}
            state={stateOf(entity.id)}
            defaultOpen={entities.length === 1}
            busy={isSubmitting}
            canAccept={canChooseTrip}
            onChange={(field, value) =>
              setEdits((prev) => ({ ...prev, [entity.id]: { ...dataOf(entity), [field]: value } }))
            }
            onAccept={() => void addItems([entity.id])}
            onReject={() => void handleReject(entity.id)}
          />
        ))}
      </ul>

      {addedTrip && (
        <Notice tone="success" className="mb-4">
          <p>{addedTrip.message}</p>
          <Link
            to={buildTripDayUrl(addedTrip.id, null)}
            onClick={onComplete}
            className="mt-1 inline-block text-sm font-semibold text-primary-600 dark:text-gold hover:underline"
          >
            Open the trip
          </Link>
        </Notice>
      )}

      <div className="flex gap-3 justify-end">
        {allSettled ? (
          <button
            type="button"
            onClick={onComplete}
            className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
          >
            Done
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-stone-600 dark:text-dusk-400 hover:text-stone-800 dark:hover:text-dusk-200"
            >
              Review later
            </button>
            <button
              type="button"
              onClick={() => void addItems(openIds)}
              disabled={isSubmitting || !canChooseTrip}
              className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Adding…' : `Add all (${open.length})`}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
