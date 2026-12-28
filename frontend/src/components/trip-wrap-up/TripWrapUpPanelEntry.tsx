import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import tripService from '../../services/trip.service';
import { useShowBudget } from '../../hooks/useShowBudget';
import { useTripEditAccess } from '../../hooks/useTripEditAccess';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { dayKeyInTimezone } from '../../utils/timezone';
import { hasTripEnded } from '../../utils/tripWrapUp';

const TripWrapUpModal = lazy(() => import('./TripWrapUpModal'));

/**
 * The Relive panel's way into the wrap-up flow, for anyone who can edit a trip that has ended.
 * Always available (it ignores "Remind me later" and "Don't ask again", which only quiet Home).
 */
export default function TripWrapUpPanelEntry({ tripId }: { tripId: number }) {
  const { canEdit } = useTripEditAccess(tripId);
  const showCosts = useShowBudget();
  const resolveTz = useTimezoneResolver();
  const [open, setOpen] = useState(false);
  const { data: trip } = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => tripService.getTripById(tripId),
    staleTime: 60 * 1000,
  });
  if (!canEdit || !trip) return null;
  const todayKey = dayKeyInTimezone(new Date().toISOString(), resolveTz(trip.timezone));
  if (!todayKey || !hasTripEnded(trip, todayKey)) return null;
  return (
    <div className="panel space-y-2.5 text-sm" data-testid="wrap-up-entry">
      <h3 className="eyebrow text-primary-700 dark:text-gold">Wrap up this trip</h3>
      <p className="text-slate dark:text-dusk-400">
        Link photos, rate places{showCosts ? ', settle up' : ''} and finish in two minutes. Skip any step.
      </p>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary btn-sm w-full">
        Start wrap-up
      </button>
      {open && (
        <Suspense fallback={null}>
          <TripWrapUpModal isOpen onClose={() => setOpen(false)} trip={trip} />
        </Suspense>
      )}
    </div>
  );
}
