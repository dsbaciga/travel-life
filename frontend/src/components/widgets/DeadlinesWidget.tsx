/**
 * DeadlinesWidget - Undismissed booking deadlines (cancellation cutoffs,
 * check-in windows, payment due dates) due soon across all trips, including
 * overdue ones. Renders nothing when there are none.
 */

import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import bookingDeadlineService from '../../services/bookingDeadline.service';
import { DEADLINE_KIND_LABELS, type UpcomingBookingDeadline } from '../../types/bookingDeadline';
import { formatDateTimeInTimezone } from '../../utils/timezone';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useTripLinks, type TripItemType } from '../../utils/tripLinks';

export default function DeadlinesWidget() {
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const tripLinks = useTripLinks();

  const { data: deadlines } = useQuery<UpcomingBookingDeadline[]>({
    queryKey: ['deadlines', 'upcoming'],
    queryFn: () => bookingDeadlineService.getUpcoming(),
    staleTime: 5 * 60 * 1000,
  });

  const dismiss = useMutation({
    mutationFn: (d: UpcomingBookingDeadline) =>
      bookingDeadlineService.updateDeadline(d.tripId, d.id, { dismissed: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deadlines'] });
    },
    onError: () => toast.error("Couldn't dismiss deadline. Try again."),
  });

  // The booking a deadline belongs to, when it has one; otherwise the Deadlines tab.
  const deadlineUrl = (d: UpcomingBookingDeadline): string => {
    if (d.entityType && d.entityId != null) {
      const type: TripItemType = d.entityType;
      return tripLinks.itemUrl(d.trip.id, { type, id: d.entityId });
    }
    return tripLinks.itemUrl(d.trip.id, { type: 'deadline', id: d.id });
  };

  if (!deadlines || deadlines.length === 0) {
    return null;
  }

  const now = Date.now();

  return (
    <section
      aria-labelledby="booking-deadlines-heading"
      className="card border-amber-300/60 dark:border-amber-500/30"
    >
      <div className="mb-3">
        <p className="eyebrow text-amber-700 dark:text-amber-400">Coming up</p>
        <h2
          id="booking-deadlines-heading"
          className="text-lg font-display font-bold text-charcoal dark:text-white"
        >
          Booking deadlines
        </h2>
        <p className="text-xs text-slate dark:text-dusk-400">
          Due within 30 days, plus anything overdue
        </p>
      </div>

      <ul className="space-y-3">
        {deadlines.map((d) => {
          const overdue = new Date(d.dueAt).getTime() < now;
          return (
            <li key={d.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-charcoal dark:text-white">
                  {d.title?.trim() || DEADLINE_KIND_LABELS[d.kind]}
                  {overdue && (
                    <span className="ml-2 text-xs font-medium text-red-600 dark:text-red-400">
                      Overdue
                    </span>
                  )}
                </p>
                <p className="text-sm text-slate dark:text-dusk-400 break-words tabular-nums">
                  <Link
                    to={deadlineUrl(d)}
                    className="hover:underline text-primary-600 dark:text-gold break-words"
                  >
                    {d.trip.title}
                  </Link>
                  {' · '}
                  {formatDateTimeInTimezone(d.dueAt, resolveTz(d.trip.timezone))}
                </p>
                {d.note && (
                  <p className="text-xs text-slate dark:text-dusk-400 truncate">{d.note}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss.mutate(d)}
                disabled={dismiss.isPending}
                aria-label={`Mark ${d.title?.trim() || DEADLINE_KIND_LABELS[d.kind]} done`}
                className="shrink-0 inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-lg text-sm font-medium text-slate hover:text-charcoal dark:text-dusk-400 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 disabled:opacity-50 transition-colors"
              >
                Done
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
