import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import tripTrackService from '../../services/tripTrack.service';
import collaborationService from '../../services/collaboration.service';
import activityService from '../../services/activity.service';
import geocodingService, { cityFromGeocode, countryCodeFromGeocode } from '../../services/geocoding.service';
import invalidateTripItems from '../../lib/invalidateTripItems';
import { getApiErrorMessage } from '../../lib/errors';
import { useAuthStore } from '../../store/authStore';
import { useTripEditAccess } from '../../hooks/useTripEditAccess';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import {
  formatStopDuration,
  readDismissals,
  routeDismissalsKey,
  skippedHintId,
  stopHintId,
  writeDismissals,
} from '../../utils/routeHints';
import { formatTimeInTimezone } from '../../utils/timezone';
import type { UnloggedStopHint } from '../../types/tripTrack';
import PlaceFormModal from '../cities/PlaceFormModal';
import Icon from '../ui/Icon';

interface FromYourRouteCardProps {
  tripId: number;
  /** The day on screen, YYYY-MM-DD. */
  dayKey: string;
  tripTimezone: string;
}

interface PlaceDraft {
  hintId: string;
  initial: {
    name?: string;
    address?: string;
    city?: string;
    countryCode?: string;
    latitude: number;
    longitude: number;
  };
}

/**
 * "From your route": what the user's own recorded route says about the selected day, in the Relive
 * phase. Planned items the route never came near ("Skipped?") and long stops that match nothing
 * ("Stopped here ... Add it?"). Edit access only, and nothing is rendered when there is nothing to say.
 *
 * Dismissals ("I was there", "Dismiss") are kept in this browser's localStorage per trip and user,
 * not on the server.
 */
export default function FromYourRouteCard({ tripId, dayKey, tripTimezone }: FromYourRouteCardProps) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);
  const { canEdit } = useTripEditAccess(tripId);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const storageKey = routeDismissalsKey(tripId, userId);
  const [dismissed, setDismissed] = useState<{ key: string; ids: Set<string> }>(() => ({
    key: storageKey,
    ids: readDismissals(storageKey),
  }));
  // The signed-in user or trip changed under a mounted card: read that person's dismissals.
  const dismissedIds = dismissed.key === storageKey ? dismissed.ids : readDismissals(storageKey);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [placeDraft, setPlaceDraft] = useState<PlaceDraft | null>(null);

  const visitsKey = useMemo(() => ['trackVisits', tripId, dayKey, tripTimezone], [tripId, dayKey, tripTimezone]);
  const { data } = useQuery({
    queryKey: visitsKey,
    queryFn: () => tripTrackService.getVisits(tripId, dayKey, tripTimezone),
    enabled: canEdit,
    staleTime: 2 * 60 * 1000,
    retry: false,
    // Another day's stops must not show under this day while it loads (the app default keeps them).
    placeholderData: undefined,
  });

  // Only used to word the delete confirmation. If it cannot be read, assume the trip is shared.
  const { data: members } = useQuery({
    queryKey: ['tripMemberCount', tripId],
    queryFn: () => collaborationService.getCollaborators(tripId),
    enabled: canEdit,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const hasOtherMembers = members ? members.collaborators.length > 0 : true;

  const dismiss = useCallback(
    (id: string) => {
      const next = new Set(dismissedIds);
      next.add(id);
      setDismissed({ key: storageKey, ids: next });
      writeDismissals(storageKey, next);
    },
    [dismissedIds, storageKey]
  );

  const handleSkipped = async (itemId: number, name: string) => {
    const confirmed = await confirm({
      title: 'Remove this from the trip?',
      message: hasOtherMembers
        ? `"${name}" will be deleted. This removes it for everyone on the trip, and it can't be undone. Your route only shows where you went.`
        : `"${name}" will be deleted from your itinerary. This can't be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!confirmed) return;
    const id = skippedHintId(dayKey, itemId);
    setBusyId(id);
    try {
      await activityService.deleteActivity(itemId);
      await invalidateTripItems(queryClient, tripId);
      await queryClient.invalidateQueries({ queryKey: visitsKey });
      toast.success('Removed from the trip');
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Couldn't remove it. Try again."));
    } finally {
      setBusyId(null);
    }
  };

  const handleAddStop = async (stop: UnloggedStopHint) => {
    const hintId = stopHintId(dayKey, stop);
    setBusyId(hintId);
    // The name is a convenience: without a geocoder answer the form still opens with the spot.
    const found = await geocodingService.reverseGeocode(stop.latitude, stop.longitude);
    setBusyId(null);
    setPlaceDraft({
      hintId,
      initial: {
        name: found?.display_name?.split(',')[0]?.trim() || undefined,
        address: found?.display_name,
        city: cityFromGeocode(found),
        countryCode: countryCodeFromGeocode(found),
        latitude: stop.latitude,
        longitude: stop.longitude,
      },
    });
  };

  const skipped = (data?.skipped ?? []).filter((s) => !dismissedIds.has(skippedHintId(dayKey, s.id)));
  const stops = (data?.stops ?? []).filter((s) => !dismissedIds.has(stopHintId(dayKey, s)));

  if (!canEdit) return null;

  const buttonRow = 'flex shrink-0 flex-wrap items-center gap-1';
  const rowClass =
    'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-cream p-2.5 dark:border-dusk-700 dark:bg-navy-900';

  return (
    <>
      {(skipped.length > 0 || stops.length > 0) && (
        <section className="panel space-y-2" aria-labelledby="from-your-route-heading" data-testid="from-your-route">
          <h3 id="from-your-route-heading" className="eyebrow text-slate dark:text-dusk-400">
            From your route
          </h3>
          <ul className="space-y-2">
            {skipped.map((item) => {
              const id = skippedHintId(dayKey, item.id);
              return (
                <li key={id} className={rowClass}>
                  <div className="min-w-0 text-sm">
                    <p className="flex items-center gap-1.5 font-medium text-charcoal dark:text-warm-gray">
                      <Icon name="alert" size={16} />
                      Skipped?
                    </p>
                    <p className="truncate text-slate dark:text-dusk-400">{item.name}</p>
                  </div>
                  <div className={buttonRow}>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      disabled={busyId === id}
                      onClick={() => handleSkipped(item.id, item.name)}
                    >
                      Yes, skipped
                    </button>
                    <button type="button" className="btn-ghost-sm" onClick={() => dismiss(id)}>
                      I was there
                    </button>
                  </div>
                </li>
              );
            })}
            {stops.map((stop) => {
              const id = stopHintId(dayKey, stop);
              return (
                <li key={id} className={rowClass}>
                  <div className="min-w-0 text-sm">
                    <p className="flex items-center gap-1.5 font-medium text-charcoal dark:text-warm-gray">
                      <Icon name="place" size={16} />
                      Stopped here for {formatStopDuration(stop.durationMinutes)}. Add it?
                    </p>
                    <p className="text-slate dark:text-dusk-400">
                      {formatTimeInTimezone(stop.startedAt, tripTimezone, null, false)} to{' '}
                      {formatTimeInTimezone(stop.endedAt, tripTimezone, null, false)}
                    </p>
                  </div>
                  <div className={buttonRow}>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      disabled={busyId === id}
                      onClick={() => handleAddStop(stop)}
                    >
                      Add
                    </button>
                    <button type="button" className="btn-ghost-sm" onClick={() => dismiss(id)}>
                      Dismiss
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <PlaceFormModal
        tripId={tripId}
        isOpen={placeDraft !== null}
        place={null}
        initial={placeDraft?.initial}
        onClose={() => setPlaceDraft(null)}
        onSaved={() => {
          // The new place explains the stop, so the server stops reporting it.
          if (placeDraft) dismiss(placeDraft.hintId);
          void queryClient.invalidateQueries({ queryKey: visitsKey });
        }}
      />
      <ConfirmDialogComponent />
    </>
  );
}
