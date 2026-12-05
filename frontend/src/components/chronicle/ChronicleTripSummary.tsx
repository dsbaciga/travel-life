import { useMemo } from 'react';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import { TripStatus, type TripStatusType } from '../../types/trip';
import { useNow } from '../../hooks/useNow';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import Icon from '../ui/Icon';
import { nextBookings, type BookingRow } from '../../utils/nextBookings';
import { calculateTimeRemaining, formatApproximateDuration, tripDateToInstant } from '../../utils/tripCountdown';
import {
  dayIndicatorFromHome,
  formatClockTime,
  formatHourDifference,
  hoursBetweenZones,
  zoneAbbreviation,
} from '../../utils/localTime';
import { formatDateOnly, formatDateTimeInTimezone } from '../../utils/timezone';

/** How many upcoming bookings the Plan panel lists. */
const UPCOMING_LIMIT = 3;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

export interface TripCountdownProps {
  /** `YYYY-MM-DD` (or an ISO date): the trip's first day. */
  tripStartDate: string | null | undefined;
  tripStatus: TripStatusType | undefined;
}

/**
 * Plan: how long until the trip starts, on the home clock. Nothing when the trip has no start date,
 * has started or is over, or is a dream or cancelled trip (a countdown to those would mislead).
 */
export function TripCountdown({ tripStartDate, tripStatus }: TripCountdownProps) {
  const resolveTz = useTimezoneResolver();
  const homeTimezone = resolveTz();
  const now = useNow(30_000);

  const start = useMemo(
    () => (tripStartDate ? tripDateToInstant(tripStartDate, false, homeTimezone) : null),
    [tripStartDate, homeTimezone]
  );

  const counting = tripStatus === TripStatus.PLANNING || tripStatus === TripStatus.PLANNED;
  if (!counting || !start) return null;
  const remaining = calculateTimeRemaining(start, now);
  if (remaining.totalMilliseconds <= 0) return null;

  const { days, hours, minutes } = remaining;
  const headline =
    days > 0
      ? `${plural(days, 'day')} to go`
      : hours > 0
        ? `${plural(hours, 'hour')}, ${plural(minutes, 'minute')} to go`
        : `${plural(Math.max(minutes, 1), 'minute')} to go`;
  const startLabel = formatDateOnly(tripStartDate);
  const detail = [
    days > 7 ? `About ${formatApproximateDuration(days)} away.` : null,
    startLabel ? `Starts ${startLabel}.` : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="panel-tight space-y-1" data-testid="trip-countdown">
      <h3 className="eyebrow text-primary-700 dark:text-gold">Countdown</h3>
      <p className="font-display text-xl font-semibold tabular-nums text-charcoal dark:text-white">{headline}</p>
      <p className="text-xs text-slate dark:text-dusk-400">{detail}</p>
    </div>
  );
}

export interface UpcomingBookingsListProps {
  transportation: Transportation[];
  lodging: Lodging[];
  tripTimezone: string;
  /** Open the booking in the Chronicle: its day, selected in Details. */
  onOpenBooking: (booking: BookingRow) => void;
}

/** Plan: the next few legs and stays that have not started yet, each opening in Details. Nothing when none are ahead. */
export function UpcomingBookingsList({ transportation, lodging, tripTimezone, onOpenBooking }: UpcomingBookingsListProps) {
  const resolveTz = useTimezoneResolver();
  const now = useNow(60_000);
  const rows = useMemo(
    () =>
      nextBookings(
        transportation,
        lodging,
        (entityTimezone) => resolveTz(entityTimezone, tripTimezone),
        UPCOMING_LIMIT,
        now.getTime()
      ),
    [transportation, lodging, tripTimezone, resolveTz, now]
  );

  if (rows.length === 0) return null;

  return (
    <div className="panel-tight space-y-1.5" data-testid="upcoming-bookings">
      <h3 className="eyebrow text-primary-700 dark:text-gold">Next bookings</h3>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              onClick={() => onOpenBooking(row)}
              aria-label={`Open ${row.title}`}
              className="focus-ring flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-cream dark:hover:bg-navy-900"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-charcoal dark:text-white">{row.title}</span>
                <span className="block truncate text-xs text-slate dark:text-dusk-400">
                  {formatDateTimeInTimezone(row.at, row.timezone, null, { format: 'short' })}
                  {row.detail && ` · ${row.detail}`}
                </span>
              </span>
              <Icon name="chevronRight" size={16} className="shrink-0 text-slate dark:text-dusk-400" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Go: the time at the destination and at home, and how far apart they are. Nothing when the trip's
 * zone is the home zone (there is no second clock to show).
 */
export function LocalClock({ tripTimezone }: { tripTimezone: string }) {
  const resolveTz = useTimezoneResolver();
  const homeTimezone = resolveTz();
  const now = useNow(15_000);

  if (!tripTimezone || tripTimezone === homeTimezone) return null;

  const difference = hoursBetweenZones(tripTimezone, homeTimezone);
  const dayIndicator = dayIndicatorFromHome(tripTimezone, homeTimezone);

  return (
    <div className="panel-tight space-y-2" data-testid="local-clock">
      <h3 className="eyebrow text-primary-700 dark:text-gold">Local time</h3>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-semibold tabular-nums text-charcoal dark:text-white">
          {formatClockTime(now, tripTimezone)}
        </span>
        <span className="text-sm text-slate dark:text-dusk-400">{zoneAbbreviation(now, tripTimezone)}</span>
        {dayIndicator && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
            {dayIndicator}
          </span>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-2 text-sm text-slate dark:text-dusk-400">
        <span>
          Home{' '}
          <span className="font-semibold tabular-nums text-charcoal dark:text-warm-gray">
            {formatClockTime(now, homeTimezone)}
          </span>{' '}
          {zoneAbbreviation(now, homeTimezone)}
        </span>
        <span className="text-xs">{formatHourDifference(difference)}</span>
      </div>
    </div>
  );
}
