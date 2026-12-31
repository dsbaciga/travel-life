import { Link } from 'react-router';
import type { PublicTrip } from '../../services/share.service';
import MarkdownRenderer from '../MarkdownRenderer';
import { formatDateOnly } from '../../utils/timezone';

interface PublicTripHeroProps {
  trip: PublicTrip;
  token: string | undefined;
  hasStory: boolean;
}

export function PublicTripHero({ trip, token, hasStory }: PublicTripHeroProps) {
  const startDate = formatDateOnly(trip.startDate);
  const endDate = formatDateOnly(trip.endDate);
  const dateRange =
    startDate && endDate
      ? startDate === endDate
        ? startDate
        : `${startDate} – ${endDate}`
      : startDate ?? endDate;

  return (
    <header className="text-center space-y-3">
      {trip.tripTypeEmoji && (
        <div className="text-5xl" aria-hidden="true">
          {trip.tripTypeEmoji}
        </div>
      )}
      <h1 className="text-3xl sm:text-4xl font-display font-bold text-charcoal dark:text-white tracking-tight break-words">
        {trip.title}
      </h1>
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-slate dark:text-dusk-400">
        {dateRange && <span>{dateRange}</span>}
        {trip.tripType && (
          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary-100 dark:bg-gold/15 text-primary-800 dark:text-gold">
            {trip.tripType}
          </span>
        )}
      </div>
      {trip.description && (
        <div className="text-left max-w-2xl mx-auto pt-2">
          <MarkdownRenderer content={trip.description} compact />
        </div>
      )}
      {hasStory && token && (
        <Link to={`/share/${token}/story`} className="btn btn-secondary inline-flex mt-2">
          Read the story
        </Link>
      )}
    </header>
  );
}
