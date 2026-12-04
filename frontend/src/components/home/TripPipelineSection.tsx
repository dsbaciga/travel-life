import { Link } from 'react-router';
import Icon from '../ui/Icon';
import HomeTripThumb from './HomeTripThumb';
import { TripStatus, type Trip } from '../../types/trip';
import { formatTripDates } from '../../utils/dateFormat';
import { getTripStatusBadgeClasses } from '../../utils/statusColors';

interface TripPipelineSectionProps {
  trips: Trip[];
  /** Trip ID already featured in the hero card, excluded here to avoid duplication. */
  featuredTripId: number | null;
}

const PIPELINE_RANK: Partial<Record<Trip['status'], number>> = {
  [TripStatus.IN_PROGRESS]: 0,
  [TripStatus.PLANNED]: 1,
  [TripStatus.PLANNING]: 2,
  [TripStatus.DREAM]: 3,
};

function summarizeTripProgress(trip: Trip): string {
  const counts = trip._count;
  if (!counts) return trip.status === TripStatus.DREAM ? 'Idea' : 'Placeholder';

  const parts = [
    counts.locations > 0 && `${counts.locations} ${counts.locations === 1 ? 'place' : 'places'}`,
    counts.lodging > 0 && `${counts.lodging} ${counts.lodging === 1 ? 'stay' : 'stays'}`,
    counts.transportation > 0 &&
      `${counts.transportation} ${counts.transportation === 1 ? 'leg' : 'legs'}`,
    counts.activities > 0 && `${counts.activities} ${counts.activities === 1 ? 'activity' : 'activities'}`,
  ].filter(Boolean) as string[];

  if (parts.length === 0) {
    return trip.status === TripStatus.DREAM ? 'Dream placeholder' : 'No details yet';
  }
  return parts.slice(0, 3).join(' · ');
}

/**
 * Shows upcoming, planning, and dream/placeholder trips not already featured
 * in the hero card, so ideas and parallel plans are always visible on Home.
 */
export default function TripPipelineSection({ trips, featuredTripId }: TripPipelineSectionProps) {
  const pipelineTrips = trips
    .filter(
      (trip) =>
        !trip.archived &&
        trip.id !== featuredTripId &&
        PIPELINE_RANK[trip.status] !== undefined
    )
    .sort((a, b) => {
      const rankA = PIPELINE_RANK[a.status] ?? 99;
      const rankB = PIPELINE_RANK[b.status] ?? 99;
      if (rankA !== rankB) return rankA - rankB;
      const dateA = a.startDate ? Date.parse(a.startDate) : Number.MAX_SAFE_INTEGER;
      const dateB = b.startDate ? Date.parse(b.startDate) : Number.MAX_SAFE_INTEGER;
      return dateA - dateB;
    })
    .slice(0, 5);

  return (
    <section aria-labelledby="trip-pipeline-heading" className="card flex flex-col">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <div>
          <p className="eyebrow text-slate dark:text-dusk-400">On the horizon</p>
          <h2
            id="trip-pipeline-heading"
            className="text-xl font-display font-bold text-charcoal dark:text-white"
          >
            Upcoming & ideas
          </h2>
        </div>
        <Link
          to="/trips"
          className="flex-none inline-flex items-center min-h-[44px] -my-2 text-sm font-medium text-primary-600 dark:text-gold hover:underline"
        >
          All trips →
        </Link>
      </div>

      {pipelineTrips.length === 0 ? (
        <div className="flex-1 flex flex-col items-start justify-center rounded-xl border border-dashed border-primary-500/20 dark:border-dusk-700 bg-cream/50 dark:bg-navy-900/30 p-5">
          <p className="text-sm font-medium text-charcoal dark:text-white">
            No other trips or ideas queued up
          </p>
          <p className="mt-1 text-sm text-slate dark:text-dusk-400">
            Save a dream destination or start planning another trip to keep your backlog here.
          </p>
          <Link to="/trips/new" className="btn btn-secondary mt-3 inline-flex items-center gap-1.5 text-sm">
            <Icon name="add" size={16} />
            Add trip or idea
          </Link>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {pipelineTrips.map((trip) => (
            <li key={trip.id}>
              <Link
                to={`/trips/${trip.id}`}
                className="group flex items-center gap-3 p-2.5 -mx-1 rounded-xl hover:bg-primary-50/70 dark:hover:bg-navy-900/60 transition-colors"
              >
                <HomeTripThumb trip={trip} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-base text-charcoal dark:text-white group-hover:text-primary-600 dark:group-hover:text-gold truncate transition-colors">
                      {trip.title}
                    </span>
                    <span className={`flex-none ${getTripStatusBadgeClasses(trip.status)}`}>
                      {trip.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate dark:text-dusk-400 truncate mt-0.5 tabular-nums">
                    {trip.startDate ? formatTripDates(trip.startDate, trip.endDate) : 'Dates TBD'}
                    {' · '}
                    {summarizeTripProgress(trip)}
                  </p>
                </div>
                <Icon
                  name="chevronRight"
                  size={18}
                  className="text-slate/60 dark:text-dusk-500 group-hover:text-primary-600 dark:group-hover:text-gold transition-colors"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
