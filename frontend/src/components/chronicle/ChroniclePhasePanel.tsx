import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { Transportation } from '../../types/transportation';
import type { WeatherDisplay } from '../../types/weather';
import flightTrackingService from '../../services/flightTracking.service';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useUnits } from '../../hooks/useUnits';
import { getApiErrorMessage } from '../../lib/errors';
import { hasWeatherTemperature, weatherSummary } from '../../utils/chronicleWeather';
import FlightStatusBadge from '../FlightStatusBadge';
import Icon from '../ui/Icon';
import EmptyState from '../EmptyState';
import { chronicleTypeLabel } from './chronicleTypes';
import { friendlyZoneLabel } from './chronicleOptions';
import type { TripPhase } from '../../hooks/useTripPhase';
import type { SavedLink } from '../../types/savedLink';
import type { BookingDeadline } from '../../types/bookingDeadline';
import type { EssentialsSection } from '../../utils/chronicleUrlState';
import { unscheduledTitle, type ChronicleBlock } from '../../utils/dayChronicle';
import { deadlineLabel, upcomingDeadlines } from '../../utils/chronicleDeadlines';
import { formatDateTimeInTimezone } from '../../utils/timezone';
import type { Lodging } from '../../types/lodging';
import type { TripStatusType } from '../../types/trip';
import type { BookingRow } from '../../utils/nextBookings';
import WeatherRefreshButton from './WeatherRefreshButton';
import { LocalClock, TripCountdown, UpcomingBookingsList } from './ChronicleTripSummary';

export interface ChroniclePhasePanelProps {
  phase: TripPhase;
  /** Go: the trip, for refreshing its flights and weather. */
  tripId?: number;
  /** Plan: the trip's first day, for the countdown. No date, no countdown. */
  tripStartDate?: string | null;
  /** Plan: the countdown only runs for a Planning or Planned trip. */
  tripStatus?: TripStatusType;
  /** Plan: the legs the "Next bookings" block lists. */
  transportation?: Transportation[];
  /** Plan: the stays the "Next bookings" block lists. */
  lodging?: Lodging[];
  /** Plan: a "Next bookings" row was chosen; the Chronicle opens that item on its day. */
  onOpenBooking?: (booking: BookingRow) => void;
  tripTimezone: string;
  /** Go: the weather for today in the trip's time zone, if the trip has any. */
  todayWeather?: WeatherDisplay;
  /** Go: the next flight still to come (or in the air), if any. */
  nextFlight?: Transportation | null;
  /** 0-based index of the day on screen, for the "+ Day N" buttons. Ignored when `dayLabel` is set. */
  activeDayIndex?: number;
  /** What the "+ Day N" buttons say, e.g. "Day 3" or "Dec 3" for a day outside the trip. */
  dayLabel?: string;
  unscheduled: ChronicleBlock[];
  savedLinks: SavedLink[];
  deadlines: BookingDeadline[];
  totalPhotosCount: number;
  journalCount: number;
  /** The unscheduled item open in Details, if any. */
  inspectedKey: string | null;
  /** Narrow screens have no side Inspector: this item's Inspector shows under its row. */
  inlineInspectKey: string | null;
  renderInspector: (block: ChronicleBlock) => ReactNode;
  onInspect: (block: ChronicleBlock) => void;
  onSchedule: (block: ChronicleBlock) => void;
  onUseSavedLink: (link: SavedLink) => void;
  onImportPdf: () => void;
  /** Opens a section of the Chronicle's Essentials view (deadlines, emergency card, local norms). */
  onOpenView: (section: EssentialsSection) => void;
  onShare: () => void;
  /** Plan only: shown above the Triage tray (the "things need attention" card). */
  attention?: ReactNode;
}

const cardClass = 'panel';
const rowClass =
  'p-2.5 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 flex items-center justify-between gap-2';
const pillButtonClass = 'btn-ghost-sm shrink-0';

/** Booking deadlines still ahead, soonest first, with a way into the Deadlines section. */
function DeadlinesList({
  deadlines,
  tripTimezone,
  onOpenView,
}: Pick<ChroniclePhasePanelProps, 'deadlines' | 'tripTimezone' | 'onOpenView'>) {
  const upcoming = upcomingDeadlines(deadlines);
  return (
    <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 space-y-1.5 text-sm" data-testid="chronicle-deadlines">
      <div className="flex items-center justify-between gap-2">
        <h4 className="eyebrow text-slate dark:text-dusk-400">Booking deadlines</h4>
        <button
          type="button"
          onClick={() => onOpenView('deadlines')}
          className="btn-link-sm"
        >
          All deadlines
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
      {upcoming.length === 0 ? (
        <p className="text-slate dark:text-dusk-400">Nothing coming up.</p>
      ) : (
        <ul className="space-y-1">
          {upcoming.map((deadline) => (
            <li key={deadline.id} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-charcoal dark:text-warm-gray">{deadlineLabel(deadline)}</span>
              <span className="shrink-0 tabular-nums text-slate dark:text-dusk-400">
                {formatDateTimeInTimezone(deadline.dueAt, tripTimezone, null, {
                  includeTimezone: false,
                  format: 'short',
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TriageTray(props: ChroniclePhasePanelProps) {
  const {
    unscheduled,
    savedLinks,
    activeDayIndex = 0,
    dayLabel: dayLabelProp,
    inspectedKey,
    inlineInspectKey,
    renderInspector,
    onInspect,
    onSchedule,
    onUseSavedLink,
    onImportPdf,
  } = props;
  const dayLabel = dayLabelProp ?? `Day ${activeDayIndex + 1}`;
  return (
    <div className={`${cardClass} space-y-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="eyebrow text-primary-700 dark:text-gold">Triage tray</h3>
        <button type="button" onClick={onImportPdf} className="btn-link-sm">
          <Icon name="add" size={16} />
          Import PDF
        </button>
      </div>
      {unscheduled.length === 0 && savedLinks.length === 0 ? (
        <EmptyState.Compact
          icon="checklist"
          message="Nothing with no day yet. Import a PDF or save a link to fill this tray."
          className="py-3 text-sm"
        />
      ) : (
        <ul role="list" aria-label="Items with no day yet" className="space-y-2 max-h-[320px] overflow-y-auto pr-1" data-testid="triage-items">
          {unscheduled.map((block) => {
            const title = unscheduledTitle(block);
            return (
              <li key={block.key} className="space-y-2">
                <div
                  className={`${rowClass} ${inspectedKey === block.key ? 'border-primary-500 dark:border-gold' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onInspect(block)}
                    aria-label={`Open ${title}`}
                    aria-current={inspectedKey === block.key ? 'true' : undefined}
                    className="focus-ring min-w-0 flex-1 rounded-lg text-left"
                  >
                    <div className="text-xs font-semibold text-slate dark:text-dusk-400">
                      {chronicleTypeLabel(block.entityType)}
                    </div>
                    <div className="truncate font-display text-base font-semibold text-charcoal dark:text-white">{title}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSchedule(block)}
                    className={pillButtonClass}
                    title={`Schedule on ${dayLabel}`}
                    aria-label={`Schedule ${title} on ${dayLabel}`}
                  >
                    <Icon name="add" size={16} />
                    {dayLabel}
                  </button>
                </div>
                {inlineInspectKey === block.key && (
                  <div className="lg:hidden rounded-2xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 p-2">
                    {renderInspector(block)}
                  </div>
                )}
              </li>
            );
          })}
          {savedLinks.map((link) => (
            <li key={`sl-${link.id}`} className={rowClass}>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate dark:text-dusk-400">Saved link</div>
                <div className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                  {link.title || link.url}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUseSavedLink(link)}
                className={pillButtonClass}
                aria-label={`Add ${link.title || link.url} to ${dayLabel}`}
              >
                <Icon name="add" size={16} />
                {dayLabel}
              </button>
            </li>
          ))}
        </ul>
      )}
      {unscheduled.some((block) => block.entityType === 'transportation') && (
        <p className="text-xs text-slate dark:text-dusk-400">
          Activities and custom items go on the day as all-day. Transport starts at 12:00 AM, so set its
          time in Details.
        </p>
      )}
      <div>
        <DeadlinesList
          deadlines={props.deadlines}
          tripTimezone={props.tripTimezone}
          onOpenView={props.onOpenView}
        />
      </div>
    </div>
  );
}

/**
 * Today's weather for the Pocket reference, with a way to ask for a fresh forecast. No forecast row
 * when there is none for today; the refresh action stays (it needs a trip and a QueryClient).
 */
function PocketWeather({ weather, tripId }: { weather: WeatherDisplay | undefined; tripId: number | undefined }) {
  const { formatTemperature } = useUnits();
  const hasForecast = hasWeatherTemperature(weather);
  if (!hasForecast && tripId === undefined) return null;
  return (
    <div className="space-y-1">
      {hasForecast && (
        <div className="flex items-center justify-between gap-2" data-testid="pocket-weather">
          <span className="text-slate dark:text-dusk-400">Today</span>
          <span
            className="min-w-0 inline-flex items-center gap-1.5 font-semibold text-charcoal dark:text-white"
            title={weatherSummary(weather, (value) => formatTemperature(value))}
          >
            <Icon name={weather.icon} size={16} />
            <span className="truncate">
              {weather.conditions ? `${weather.conditions}, ` : ''}
              {[weather.high, weather.low]
                .filter((value): value is number => value !== null)
                .map((value) => formatTemperature(value))
                .join(' / ')}
            </span>
          </span>
        </div>
      )}
      {tripId !== undefined && (
        <div className="flex justify-end">
          <WeatherRefreshButton tripId={tripId} />
        </div>
      )}
    </div>
  );
}

/** The next flight and its status, with a way to ask for fresh status. Needs a QueryClient. */
function PocketFlight({
  tripId,
  flight,
  tripTimezone,
}: {
  tripId: number | undefined;
  flight: Transportation;
  tripTimezone: string;
}) {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitLock();
  const from = flight.fromLocation?.name || flight.fromLocationName;
  const to = flight.toLocation?.name || flight.toLocationName;
  const route = from && to ? `${from} to ${to}` : 'Flight';
  const departs = formatDateTimeInTimezone(flight.departureTime, flight.startTimezone || tripTimezone, null, {
    includeTimezone: false,
    format: 'short',
  });

  const handleRefresh = () =>
    run(async () => {
      if (tripId === undefined) return;
      try {
        await flightTrackingService.refreshFlightsForTrip(tripId);
        await queryClient.invalidateQueries({ queryKey: ['transportation', tripId] });
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't refresh flights. Try again."));
      }
    });

  return (
    <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 space-y-1.5" data-testid="pocket-flight">
      <div className="flex items-center justify-between gap-2">
        <h4 className="eyebrow text-slate dark:text-dusk-400">Next flight</h4>
        {tripId !== undefined && (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isSubmitting}
            className="btn-link-sm"
          >
            {isSubmitting ? 'Refreshing…' : 'Refresh flights'}
          </button>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-charcoal dark:text-warm-gray">{route}</span>
        <span className="shrink-0 tabular-nums text-slate dark:text-dusk-400">{departs}</span>
      </div>
      <FlightStatusBadge flightTracking={flight.flightTracking} compact />
    </div>
  );
}

function PocketReference(props: ChroniclePhasePanelProps) {
  const { tripTimezone, onOpenView } = props;
  return (
    <div className={`${cardClass} space-y-2 text-sm`}>
      <h3 className="eyebrow text-primary-700 dark:text-gold">Pocket reference</h3>
      <div className="flex justify-between gap-2">
        <span className="text-slate dark:text-dusk-400">Time zone</span>
        <span className="font-semibold text-charcoal dark:text-white">{friendlyZoneLabel(tripTimezone)}</span>
      </div>
      <PocketWeather weather={props.todayWeather} tripId={props.tripId} />
      {props.nextFlight && (
        <PocketFlight tripId={props.tripId} flight={props.nextFlight} tripTimezone={tripTimezone} />
      )}
      <DeadlinesList deadlines={props.deadlines} tripTimezone={tripTimezone} onOpenView={onOpenView} />
      <div className="pt-2 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => onOpenView('emergency')}
          className="btn-ghost-sm w-full justify-between"
        >
          Emergency card
          <Icon name="chevronRight" size={16} />
        </button>
        <button
          type="button"
          onClick={() => onOpenView('local-norms')}
          className="btn-ghost-sm w-full justify-between"
        >
          Local norms and tips
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </div>
  );
}

function MemoriesCard({ totalPhotosCount, journalCount, onShare }: ChroniclePhasePanelProps) {
  return (
    <div className={`${cardClass} space-y-2.5 text-sm`}>
      <h3 className="eyebrow text-primary-700 dark:text-gold">Trip memories</h3>
      <div className="text-slate dark:text-dusk-400">
        <strong className="text-charcoal dark:text-white">{totalPhotosCount}</strong> photos ·{' '}
        <strong className="text-charcoal dark:text-white">{journalCount}</strong> journal entries
      </div>
      <button type="button" onClick={onShare} className="btn btn-secondary btn-sm w-full">
        Share trip story
      </button>
    </div>
  );
}

/** Plan: the countdown and the next bookings. Each shows only when it has something to say. */
function PlanTripSummary(props: ChroniclePhasePanelProps) {
  return (
    <>
      <TripCountdown tripStartDate={props.tripStartDate} tripStatus={props.tripStatus} />
      {props.onOpenBooking && (
        <UpcomingBookingsList
          transportation={props.transportation ?? []}
          lodging={props.lodging ?? []}
          tripTimezone={props.tripTimezone}
          onOpenBooking={props.onOpenBooking}
        />
      )}
    </>
  );
}

/** The phase's side card: the Triage tray (Plan), Pocket reference (Go) or Trip memories (Relive). */
export default function ChroniclePhasePanel(props: ChroniclePhasePanelProps) {
  if (props.phase === 'plan') {
    return (
      <div className="space-y-3">
        {props.attention}
        <PlanTripSummary {...props} />
        <TriageTray {...props} />
      </div>
    );
  }
  if (props.phase === 'go') {
    return (
      <div className="space-y-3">
        <LocalClock tripTimezone={props.tripTimezone} />
        <PocketReference {...props} />
      </div>
    );
  }
  return <MemoriesCard {...props} />;
}
