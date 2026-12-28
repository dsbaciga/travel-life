import { useShowBudget } from '../../hooks/useShowBudget';
import { lazy, Suspense, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import tripService from '../../services/trip.service';
import collaborationService from '../../services/collaboration.service';
import { useUser } from '../../store/authStore';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { dayKeyInTimezone, formatDateOnly } from '../../utils/timezone';
import {
  endedRecently,
  isNudgeHidden,
  snoozeUntil,
  tripLastDayKey,
  updateWrapUpState,
  readWrapUpState,
} from '../../utils/tripWrapUp';
import type { Trip } from '../../types/trip';
import Icon from '../ui/Icon';

const TripWrapUpModal = lazy(() => import('./TripWrapUpModal'));

/** The trips the card looks at; a trip that ended in the last 30 days is among the latest starts. */
const CANDIDATE_LIMIT = 5;

/**
 * Home: "Wrap up your trip to X" for a trip that ended in the last 30 days and has not been wrapped
 * up. Only for trips the user can edit. "Remind me later" (3 days) and "Don't ask again" are kept in
 * localStorage per user and trip, so they only apply on this browser. Renders nothing otherwise.
 */
export default function TripWrapUpDashboardCard() {
  const user = useUser();
  const showCosts = useShowBudget();
  const resolveTz = useTimezoneResolver();
  // Bumped after a local change so the card re-reads what it remembers.
  const [, setVersion] = useState(0);
  const [openTrip, setOpenTrip] = useState<Trip | null>(null);

  const { data: trips = [] } = useQuery<Trip[]>({
    queryKey: ['trips', 'wrap-up-candidates'],
    queryFn: async () => (await tripService.getTrips({ limit: 50, sort: 'startDate-desc' })).trips,
    staleTime: 5 * 60 * 1000,
    enabled: !!user,
  });

  const now = Date.now();
  const candidates = user
    ? trips
        .filter((trip) => {
          const todayKey = dayKeyInTimezone(new Date(now).toISOString(), resolveTz(trip.timezone));
          return (
            !!todayKey &&
            endedRecently(trip, todayKey) &&
            !isNudgeHidden(readWrapUpState(user.id, trip.id), now)
          );
        })
        .sort((a, b) => (tripLastDayKey(b) ?? '').localeCompare(tripLastDayKey(a) ?? ''))
        .slice(0, CANDIDATE_LIMIT)
    : [];

  // Same key as useTripEditAccess, so a view-only trip is skipped in favour of the next one.
  const permissions = useQueries({
    queries: candidates.map((trip) => ({
      queryKey: ['trip-permission', trip.id],
      queryFn: () => collaborationService.getPermissionLevel(trip.id),
      staleTime: 5 * 60 * 1000,
    })),
  });
  const index = candidates.findIndex((_, i) => {
    const permission = permissions[i]?.data;
    return !!permission && (permission.isOwner || permission.permissionLevel === 'edit' || permission.permissionLevel === 'admin');
  });
  const trip = index === -1 ? null : candidates[index];
  if (!user || !trip) {
    return openTrip ? (
      <Suspense fallback={null}>
        <TripWrapUpModal isOpen onClose={() => { setOpenTrip(null); setVersion((v) => v + 1); }} trip={openTrip} />
      </Suspense>
    ) : null;
  }

  const lastDay = tripLastDayKey(trip);
  const remindLater = () => {
    updateWrapUpState(user.id, trip.id, (s) => ({ ...s, snoozedUntil: snoozeUntil(Date.now()) }));
    setVersion((v) => v + 1);
  };
  const dontAsk = () => {
    updateWrapUpState(user.id, trip.id, (s) => ({ ...s, dismissed: true }));
    setVersion((v) => v + 1);
  };

  return (
    <>
      <section className="card" aria-labelledby="wrap-up-heading" data-testid="wrap-up-card">
        <p className="eyebrow text-primary-700 dark:text-gold">Welcome back</p>
        <h2 id="wrap-up-heading" className="mt-0.5 flex items-start gap-2 text-lg font-display font-bold text-charcoal dark:text-white">
          <Icon name="check" size={20} className="mt-0.5 flex-none text-primary-700 dark:text-gold" />
          <span className="min-w-0 break-words">Wrap up {trip.title}</span>
        </h2>
        <p className="mt-1 text-sm text-slate dark:text-dusk-300">
          {lastDay ? `It ended ${formatDateOnly(lastDay)}. ` : ''}
          {showCosts
            ? 'Link photos, rate places, settle up and tick off checklists in about two minutes.'
            : 'Link photos, rate places and tick off checklists in about two minutes.'}{' '}
          Skip anything you like.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => setOpenTrip(trip)}>
            Start wrap-up
          </button>
          <button type="button" className="btn btn-secondary" onClick={remindLater}>
            Remind me later
          </button>
          <button type="button" className="btn-link-sm min-h-[44px]" onClick={dontAsk}>
            Don&apos;t ask again
          </button>
        </div>
        <p className="mt-2 text-xs text-slate dark:text-dusk-400">
          Your answer is remembered on this device only.
        </p>
      </section>
      {openTrip && (
        <Suspense fallback={null}>
          <TripWrapUpModal
            isOpen
            onClose={() => {
              setOpenTrip(null);
              setVersion((v) => v + 1);
            }}
            trip={openTrip}
          />
        </Suspense>
      )}
    </>
  );
}
