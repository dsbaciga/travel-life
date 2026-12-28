import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import Icon, { type IconName } from '../ui/Icon';
import HomeTripThumb from './HomeTripThumb';
import HeroTripSwitcher, { type HeroTripSwitcherProps } from './HeroTripSwitcher';
import checklistService from '../../services/checklist.service';
import tripService from '../../services/trip.service';
import { TripStatus, type Trip } from '../../types/trip';
import { useShowBudget } from '../../hooks/useShowBudget';
import { getTripLength } from '../../hooks/useActiveTrip';
import { formatDateOnly } from '../../utils/timezone';
import { formatTripDates } from '../../utils/dateFormat';
import { getTripStatusBadgeClasses } from '../../utils/statusColors';
import { buildTripLensUrl, buildTripViewUrl } from '../../utils/tripLinks';

interface PlanningTripCardProps {
  trip: Trip;
  countdown: number | null;
  switcher?: HeroTripSwitcherProps;
}

interface ReadinessItem {
  key: string;
  label: string;
  detail: string;
  done: boolean;
  icon: IconName;
  to: string;
}

function eyebrowForStatus(status: Trip['status']): string {
  switch (status) {
    case TripStatus.PLANNED:
      return 'Next trip';
    case TripStatus.PLANNING:
      return 'Currently planning';
    case TripStatus.DREAM:
      return 'Trip idea';
    default:
      return 'Up next';
  }
}

function countdownLine(trip: Trip, countdown: number | null): string {
  const range = trip.startDate ? formatTripDates(trip.startDate, trip.endDate) : null;
  if (countdown == null) {
    return range ?? 'No dates yet';
  }
  if (countdown > 1) {
    return `Starts in ${countdown} days · ${range ?? formatDateOnly(trip.startDate)}`;
  }
  if (countdown === 1) {
    return `Starts tomorrow · ${range ?? formatDateOnly(trip.startDate)}`;
  }
  if (countdown === 0) {
    return `Starts today · ${range ?? formatDateOnly(trip.startDate)}`;
  }
  return `Was due to start ${formatDateOnly(trip.startDate)}`;
}

/**
 * Adaptive hero card for a trip that is planned, in planning, or a dream placeholder.
 * Surfaces what is already in place and what still needs attention, with direct links
 * into each section of the trip.
 */
export default function PlanningTripCard({ trip, countdown, switcher }: PlanningTripCardProps) {
  const tripLength = getTripLength(trip);
  const counts = trip._count;
  const showsBudget = useShowBudget() && trip.budget != null;

  const { data: checklists } = useQuery({
    queryKey: ['checklists', 'trip', trip.id],
    queryFn: () => checklistService.getChecklistsByTripId(trip.id),
    staleTime: 5 * 60 * 1000,
  });

  const { data: validationStatus } = useQuery({
    queryKey: ['trip-validation-status', trip.id],
    queryFn: () => tripService.getValidationStatus(trip.id),
    staleTime: 5 * 60 * 1000,
  });

  const checklistTotals = (checklists ?? []).reduce(
    (acc, list) => {
      const total = list.stats?.total ?? list.items?.length ?? 0;
      const checked =
        list.stats?.checked ?? list.items?.filter((item) => item.isChecked).length ?? 0;
      return { total: acc.total + total, checked: acc.checked + checked };
    },
    { total: 0, checked: 0 }
  );

  const locationCount = counts?.locations ?? 0;
  const transportCount = counts?.transportation ?? 0;
  const lodgingCount = counts?.lodging ?? 0;
  const activityCount = counts?.activities ?? 0;
  const hasDates = Boolean(trip.startDate);

  const isPlaceholder =
    !hasDates &&
    locationCount === 0 &&
    transportCount === 0 &&
    lodgingCount === 0 &&
    activityCount === 0;

  const readinessItems: ReadinessItem[] = [
    {
      key: 'dates',
      label: 'Dates',
      detail: hasDates
        ? tripLength
          ? `${tripLength} ${tripLength === 1 ? 'day' : 'days'}`
          : 'Start set'
        : 'Add dates',
      done: hasDates,
      icon: 'calendar',
      to: `/trips/${trip.id}/edit`,
    },
    {
      key: 'places',
      label: 'Places',
      detail:
        locationCount > 0
          ? `${locationCount} ${locationCount === 1 ? 'place' : 'places'}`
          : 'Add places',
      done: locationCount > 0,
      icon: 'place',
      to: buildTripViewUrl(trip.id, 'places'),
    },
    {
      key: 'transport',
      label: 'Getting there',
      detail:
        transportCount > 0
          ? `${transportCount} ${transportCount === 1 ? 'leg' : 'legs'}`
          : 'Add transport',
      done: transportCount > 0,
      icon: 'transit',
      to: buildTripLensUrl(trip.id, 'logistics'),
    },
    {
      key: 'lodging',
      label: 'Stays',
      detail:
        lodgingCount > 0
          ? `${lodgingCount} ${lodgingCount === 1 ? 'stay' : 'stays'}`
          : 'Add stays',
      done: lodgingCount > 0,
      icon: 'stay',
      to: buildTripLensUrl(trip.id, 'logistics'),
    },
    {
      key: 'activities',
      label: 'Activities',
      detail:
        activityCount > 0
          ? `${activityCount} planned`
          : 'Add activities',
      done: activityCount > 0,
      icon: 'activity',
      to: buildTripLensUrl(trip.id, 'activity'),
    },
    {
      key: 'checklists',
      label: 'Checklist',
      detail:
        checklistTotals.total > 0
          ? `${checklistTotals.checked}/${checklistTotals.total} done`
          : 'Add checklist',
      done: checklistTotals.total > 0 && checklistTotals.checked === checklistTotals.total,
      icon: 'checklist',
      to: buildTripViewUrl(trip.id, 'essentials', { section: 'checklists' }),
    },
  ];

  const completedSteps = readinessItems.filter((item) => item.done).length;
  const activeIssues = validationStatus?.activeIssues ?? 0;

  const hasSwitcher = switcher != null && switcher.total > 1;

  return (
    <section className="card" aria-labelledby="planning-trip-heading">
      {hasSwitcher && (
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-primary-500/10 dark:border-navy-700">
          <p className="eyebrow text-slate dark:text-dusk-400">{eyebrowForStatus(trip.status)}</p>
          <HeroTripSwitcher {...switcher} />
        </div>
      )}

      {/* Header row with cover thumbnail, eyebrow, title, and status */}
      <div className="flex items-start gap-4">
        <HomeTripThumb trip={trip} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {!hasSwitcher ? (
              <p className="eyebrow text-slate dark:text-dusk-400">{eyebrowForStatus(trip.status)}</p>
            ) : (
              <span className="sr-only">{eyebrowForStatus(trip.status)}</span>
            )}
            <span className={getTripStatusBadgeClasses(trip.status)}>{trip.status}</span>
          </div>
          <h2
            id="planning-trip-heading"
            className="mt-0.5 text-xl sm:text-2xl font-display font-bold text-charcoal dark:text-white break-words"
          >
            {trip.title}
          </h2>
          <p className="mt-0.5 text-sm text-slate dark:text-dusk-300 tabular-nums">
            {countdownLine(trip, countdown)}
          </p>
        </div>
      </div>

      {trip.description && (
        <p className="mt-3 text-sm text-slate dark:text-dusk-300 line-clamp-2">
          {trip.description}
        </p>
      )}

      {/* Planning readiness grid */}
      <div className="mt-4 pt-4 border-t border-primary-500/10 dark:border-navy-700">
        <div className="flex items-baseline justify-between gap-2 mb-2.5">
          <p className="eyebrow text-slate dark:text-dusk-400">
            {isPlaceholder ? 'Start shaping this trip' : 'Planning progress'}
          </p>
          <span className="text-xs text-slate dark:text-dusk-400 tabular-nums">
            {completedSteps} of {readinessItems.length} started
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {readinessItems.map((item) => (
            <Link
              key={item.key}
              to={item.to}
              className={`group flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl border transition-colors ${
                item.done
                  ? 'bg-primary-50/50 dark:bg-navy-900/60 border-primary-500/15 dark:border-navy-700 hover:border-primary-400 dark:hover:border-gold/40'
                  : 'bg-cream/60 dark:bg-navy-900/30 border-dashed border-primary-500/20 dark:border-dusk-700 hover:border-primary-400 dark:hover:border-gold/40'
              }`}
            >
              <span
                className={`flex-none w-7 h-7 rounded-lg flex items-center justify-center ${
                  item.done
                    ? 'bg-primary-100 dark:bg-gold/15 text-primary-700 dark:text-gold'
                    : 'bg-parchment dark:bg-navy-800 text-slate dark:text-dusk-400'
                }`}
              >
                <Icon name={item.done ? 'check' : item.icon} size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-slate dark:text-dusk-400 leading-tight">
                  {item.label}
                </span>
                <span
                  className={`block text-sm font-medium truncate tabular-nums ${
                    item.done
                      ? 'text-charcoal dark:text-white'
                      : 'text-primary-700 dark:text-gold group-hover:underline'
                  }`}
                >
                  {item.detail}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Optional heads-up row: validation issues or budget */}
      {(activeIssues > 0 || showsBudget) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {activeIssues > 0 && (
            <Link
              to={`/trips/${trip.id}`}
              className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 hover:underline"
            >
              <Icon name="alert" size={16} />
              <span className="tabular-nums">
                {activeIssues} planning {activeIssues === 1 ? 'note' : 'notes'} to check
              </span>
            </Link>
          )}
          {showsBudget && trip.budget != null && (
            <Link
              to={buildTripViewUrl(trip.id, 'budget')}
              className="inline-flex items-center gap-1.5 text-slate dark:text-dusk-300 hover:text-primary-600 dark:hover:text-gold"
            >
              <Icon name="budget" size={16} />
              <span className="tabular-nums">
                Budget: {trip.budget.toLocaleString()} {trip.budgetCurrency || 'USD'}
              </span>
            </Link>
          )}
        </div>
      )}

      {/* Primary actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <Link to={`/trips/${trip.id}`} className="btn btn-primary inline-flex items-center gap-1.5">
          Open trip
        </Link>
        <Link
          to={`/trips/${trip.id}/edit`}
          className="btn btn-secondary inline-flex items-center gap-1.5"
        >
          <Icon name="edit" size={16} />
          Edit details
        </Link>
      </div>
    </section>
  );
}
