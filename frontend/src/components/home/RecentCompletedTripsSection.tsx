import { Link } from 'react-router';
import Icon from '../ui/Icon';
import HomeTripThumb from './HomeTripThumb';
import { TripStatus, type Trip } from '../../types/trip';
import { formatTripDates } from '../../utils/dateFormat';

interface RecentCompletedTripsSectionProps {
  trips: Trip[];
}

function tripHighlights(trip: Trip): string {
  const counts = trip._count;
  if (!counts) return '';
  return [
    counts.locations > 0 && `${counts.locations} ${counts.locations === 1 ? 'place' : 'places'}`,
    counts.photos > 0 && `${counts.photos} ${counts.photos === 1 ? 'photo' : 'photos'}`,
    counts.journalEntries > 0 &&
      `${counts.journalEntries} ${counts.journalEntries === 1 ? 'entry' : 'entries'}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Always-present shelf of the user's most recent completed trips,
 * keeping travel history and cover photos accessible even while planning a placeholder.
 */
export default function RecentCompletedTripsSection({ trips }: RecentCompletedTripsSectionProps) {
  const completed = trips
    .filter((trip) => !trip.archived && trip.status === TripStatus.COMPLETED)
    .sort((a, b) => {
      const dateA = a.endDate ?? a.startDate ?? a.updatedAt;
      const dateB = b.endDate ?? b.startDate ?? b.updatedAt;
      return Date.parse(dateB) - Date.parse(dateA);
    })
    .slice(0, 4);

  if (completed.length === 0) return null;

  return (
    <section aria-labelledby="recent-trips-heading" className="card flex flex-col">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <div>
          <p className="eyebrow text-slate dark:text-dusk-400">Look back</p>
          <h2
            id="recent-trips-heading"
            className="text-xl font-display font-bold text-charcoal dark:text-white"
          >
            Recent trips
          </h2>
        </div>
        <Link
          to="/trips?status=Completed"
          className="flex-none inline-flex items-center min-h-[44px] -my-2 text-sm font-medium text-primary-600 dark:text-gold hover:underline"
        >
          View all →
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {completed.map((trip) => {
          const highlights = tripHighlights(trip);
          return (
            <Link
              key={trip.id}
              to={`/trips/${trip.id}`}
              className="group flex flex-col rounded-xl overflow-hidden border border-primary-500/10 dark:border-navy-700 bg-cream/60 dark:bg-navy-900/40 hover:border-primary-300 dark:hover:border-gold/40 transition-colors"
            >
              <HomeTripThumb trip={trip} size="banner" className="rounded-none" />
              <div className="p-3 min-w-0">
                <h3 className="font-display font-bold text-base text-charcoal dark:text-white group-hover:text-primary-600 dark:group-hover:text-gold truncate transition-colors">
                  {trip.title}
                </h3>
                {trip.startDate && (
                  <p className="text-xs text-slate dark:text-dusk-400 truncate mt-0.5 tabular-nums">
                    {formatTripDates(trip.startDate, trip.endDate)}
                  </p>
                )}
                {highlights && (
                  <p className="text-xs text-slate/90 dark:text-dusk-400 truncate mt-1 tabular-nums flex items-center gap-1">
                    <Icon name="photos" size={12} className="opacity-70" />
                    <span className="truncate">{highlights}</span>
                  </p>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
