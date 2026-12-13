import { useId, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Link } from 'react-router';
import { buildTripStoryUrl } from '../../utils/tripLinks';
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
import { deadlineLabel, deadlinesDueSoon, upcomingDeadlines } from '../../utils/chronicleDeadlines';
import { formatDateOnly, formatDateTimeInTimezone } from '../../utils/timezone';
import ChroniclePlaceChip from './ChroniclePlaceChip';
import type { Lodging } from '../../types/lodging';
import type { TripStatusType } from '../../types/trip';
import type { BookingRow } from '../../utils/nextBookings';
import WeatherRefreshButton from './WeatherRefreshButton';
import { LocalClock, TripCountdown, UpcomingBookingsList } from './ChronicleTripSummary';
import TripWrapUpPanelEntry from '../trip-wrap-up/TripWrapUpPanelEntry';
import FromYourRouteCard from './FromYourRouteCard';
import ChronicleDraggable from './ChronicleDraggable';

export interface ChroniclePhasePanelProps {
  phase: TripPhase;
  /** Plan on desktop: enable dragging Triage items onto days in the Day Rail. */
  dragEnabled?: boolean;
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
  /**
   * Go: the weather for the day on screen. Shown, under that day's label, when today has none
   * (a trip that is over or has not started has no "today").
   */
  dayWeather?: WeatherDisplay;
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
  /** Puts the item on the day on screen: the tray's one-tap default. */
  onSchedule: (block: ChronicleBlock) => void;
  /** The trip's days (YYYY-MM-DD), for putting an item on one other than the day on screen. */
  days: string[];
  /** What a day is called ("Day 3", "Before the trip"). */
  getDayLabel: (day: string) => string;
  onScheduleOnDay: (block: ChronicleBlock, day: string) => void;
  /** Opens the composer with "No day yet" already chosen. */
  onAddNoDay: () => void;
  /** Go and Relive: whether the "No day yet" disclosure is open. Plan always shows the tray. */
  noDayOpen: boolean;
  onNoDayOpenChange: (open: boolean) => void;
  onUseSavedLink: (link: SavedLink) => void;
  onImportBooking: () => void;
  /** Importing a booking is the trip owner's. */
  canImportBooking?: boolean;
  /** Opens a section of the Chronicle's Essentials view (deadlines, emergency card, local norms). */
  onOpenView: (section: EssentialsSection) => void;
  onShare: () => void;
  /** Plan only: shown above the Triage tray (the "things need attention" card). */
  attention?: ReactNode;
  /** Relive: the day on screen (YYYY-MM-DD), for the "From your route" card. */
  dayKey?: string;
}

const cardClass = 'panel';
const rowClass =
  'p-2.5 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 flex items-center justify-between gap-2';
const pillButtonClass = 'btn-ghost-sm shrink-0';

/** Plan: the booking deadlines still ahead in their own card, since this is when you act on them. */
function DeadlinesCard({ deadlines, tripTimezone, onOpenView }: ChroniclePhasePanelProps) {
  return (
    <div className={cardClass}>
      <DeadlinesList deadlines={upcomingDeadlines(deadlines)} tripTimezone={tripTimezone} onOpenView={onOpenView} />
    </div>
  );
}

/** Booking deadlines, soonest first, with a way into the Deadlines section. */
function DeadlinesList({
  deadlines,
  tripTimezone,
  onOpenView,
}: Pick<ChroniclePhasePanelProps, 'deadlines' | 'tripTimezone' | 'onOpenView'>) {
  return (
    <div className="space-y-1.5 text-sm" data-testid="chronicle-deadlines">
      <div className="flex items-center justify-between gap-2">
        <h3 className="eyebrow text-primary-700 dark:text-gold">Booking deadlines</h3>
        <button
          type="button"
          onClick={() => onOpenView('deadlines')}
          className="btn-link-sm"
        >
          All deadlines
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
      {deadlines.length === 0 ? (
        <p className="text-slate dark:text-dusk-400">Nothing coming up.</p>
      ) : (
        <ul className="space-y-1">
          {deadlines.map((deadline) => (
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

/** One row's way to pick a day other than the one on screen: a choice and a button, like ScheduleOnDay. */
function PickDay({
  block,
  title,
  days,
  getDayLabel,
  onScheduleOnDay,
}: Pick<ChroniclePhasePanelProps, 'days' | 'getDayLabel' | 'onScheduleOnDay'> & {
  block: ChronicleBlock;
  title: string;
}) {
  const [day, setDay] = useState('');
  const selectId = useId();
  return (
    <div className="flex flex-wrap items-center gap-2 px-1">
      <label className="sr-only" htmlFor={selectId}>
        Day for {title}
      </label>
      <select
        id={selectId}
        value={day}
        onChange={(e) => setDay(e.target.value)}
        className="input !w-auto min-h-[44px] min-w-0 flex-1 text-sm"
      >
        <option value="">Choose a day</option>
        {days.map((key) => (
          <option key={key} value={key}>
            {getDayLabel(key)} · {formatDateOnly(key, { weekday: 'short', month: 'short', day: 'numeric' })}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => day && onScheduleOnDay(block, day)}
        disabled={!day}
        aria-label={`Put ${title} on the chosen day`}
        className="btn btn-secondary min-h-[44px] disabled:cursor-not-allowed disabled:opacity-50"
      >
        Put on day
      </button>
    </div>
  );
}

/** The items with no day yet, each with a way onto the day on screen or any other day, and a way to add one. */
function NoDayItems(props: ChroniclePhasePanelProps & { withSavedLinks: boolean }) {
  const {
    unscheduled,
    savedLinks,
    withSavedLinks,
    activeDayIndex = 0,
    dayLabel: dayLabelProp,
    inspectedKey,
    inlineInspectKey,
    renderInspector,
    onInspect,
    onSchedule,
    onUseSavedLink,
    onAddNoDay,
  } = props;
  const dayLabel = dayLabelProp ?? `Day ${activeDayIndex + 1}`;
  const [pickerKey, setPickerKey] = useState<string | null>(null);
  const links = withSavedLinks ? savedLinks : [];
  return (
    <>
      {unscheduled.length === 0 && links.length === 0 ? (
        <EmptyState.Compact
          icon="checklist"
          message="Nothing with no day yet. Import a booking or save a link to fill this tray."
          className="py-3 text-sm"
        />
      ) : (
        <ul role="list" aria-label="Items with no day yet" className="space-y-2 max-h-[320px] overflow-y-auto pr-1" data-testid="triage-items">
          {unscheduled.map((block) => {
            const title = unscheduledTitle(block);
            const category = block.entityType === 'activity' ? block.raw?.category : null;
            const pickerOpen = pickerKey === block.key;
            return (
              <li key={block.key} className="space-y-2">
                <ChronicleDraggable
                  id={`triage:${block.key}`}
                  data={{ source: 'triage', block, fromDay: null }}
                  disabled={!props.dragEnabled}
                >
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
                        {category ? ` · ${category}` : ''}
                      </div>
                      <div className="truncate font-display text-base font-semibold text-charcoal dark:text-white">{title}</div>
                      {(block.place || block.endPlace) && (
                        <div className="mt-1">
                          <ChroniclePlaceChip place={block.place} endPlace={block.endPlace} />
                        </div>
                      )}
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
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
                      {props.days.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPickerKey(pickerOpen ? null : block.key)}
                          className="btn-ghost-sm min-w-[44px] !px-2"
                          title="Choose another day"
                          aria-label={`Choose another day for ${title}`}
                          aria-expanded={pickerOpen}
                        >
                          <Icon name={pickerOpen ? 'collapse' : 'calendar'} size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </ChronicleDraggable>
                {pickerOpen && (
                  <PickDay
                    block={block}
                    title={title}
                    days={props.days}
                    getDayLabel={props.getDayLabel}
                    onScheduleOnDay={props.onScheduleOnDay}
                  />
                )}
                {inlineInspectKey === block.key && (
                  <div className="lg:hidden rounded-2xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 p-2">
                    {renderInspector(block)}
                  </div>
                )}
              </li>
            );
          })}
          {links.map((link) => (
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
      <button type="button" onClick={onAddNoDay} className="btn-ghost-sm w-full justify-center">
        <Icon name="add" size={16} />
        Add item with no day
      </button>
    </>
  );
}

function TriageTray(props: ChroniclePhasePanelProps) {
  const { onImportBooking } = props;
  return (
    <div className={`${cardClass} space-y-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="eyebrow text-primary-700 dark:text-gold">Triage tray</h3>
        {props.canImportBooking && (
          <button type="button" onClick={onImportBooking} className="btn-link-sm">
            <Icon name="add" size={16} />
            Import booking
          </button>
        )}
      </div>
      <NoDayItems {...props} withSavedLinks />
    </div>
  );
}

/** Go and Relive: the items with no day yet, tucked behind a count so they do not crowd the panel. */
function NoDayDisclosure(props: ChroniclePhasePanelProps) {
  const { unscheduled, noDayOpen, onNoDayOpenChange } = props;
  const bodyId = useId();
  if (unscheduled.length === 0) return null;
  return (
    <div className={`${cardClass} space-y-2.5`} data-testid="no-day-disclosure">
      <button
        type="button"
        onClick={() => onNoDayOpenChange(!noDayOpen)}
        aria-expanded={noDayOpen}
        aria-controls={bodyId}
        className="focus-ring flex w-full items-center justify-between gap-2 rounded-lg text-left"
      >
        <h3 className="eyebrow text-primary-700 dark:text-gold">No day yet ({unscheduled.length})</h3>
        <Icon name={noDayOpen ? 'collapse' : 'expand'} size={20} />
      </button>
      <div id={bodyId} hidden={!noDayOpen} className="space-y-2.5">
        {noDayOpen && <NoDayItems {...props} withSavedLinks={false} />}
      </div>
    </div>
  );
}

/**
 * The weather for the Pocket reference, with a way to ask for fresh weather. Today's when today is a
 * day of the trip with weather; otherwise the weather for the day on screen, under that day's label.
 * With a trip but no weather for either, it says so, so a refresh that finds nothing is not silent.
 */
function PocketWeather({
  todayWeather,
  dayWeather,
  dayLabel,
  tripId,
}: {
  todayWeather: WeatherDisplay | undefined;
  dayWeather: WeatherDisplay | undefined;
  dayLabel: string | undefined;
  tripId: number | undefined;
}) {
  const { formatTemperature } = useUnits();
  const showsToday = hasWeatherTemperature(todayWeather) || !dayLabel;
  const weather = showsToday ? todayWeather : dayWeather;
  const label = showsToday ? 'Today' : dayLabel;
  const hasWeather = hasWeatherTemperature(weather);
  if (!hasWeather && tripId === undefined) return null;
  return (
    <div className="space-y-1">
      {hasWeather ? (
        <div className="flex items-center justify-between gap-2" data-testid="pocket-weather">
          <span className="text-slate dark:text-dusk-400">{label}</span>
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
      ) : (
        <div className="flex items-center justify-between gap-2" data-testid="pocket-weather-empty">
          <span className="text-slate dark:text-dusk-400">Weather</span>
          <span className="text-slate dark:text-dusk-400">None for {showsToday ? 'today' : dayLabel}</span>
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
  const dueSoon = deadlinesDueSoon(props.deadlines);
  return (
    <div className={`${cardClass} space-y-2 text-sm`}>
      <h3 className="eyebrow text-primary-700 dark:text-gold">Pocket reference</h3>
      <div className="flex justify-between gap-2">
        <span className="text-slate dark:text-dusk-400">Time zone</span>
        <span className="font-semibold text-charcoal dark:text-white">{friendlyZoneLabel(tripTimezone)}</span>
      </div>
      <PocketWeather
        todayWeather={props.todayWeather}
        dayWeather={props.dayWeather}
        dayLabel={props.dayLabel}
        tripId={props.tripId}
      />
      {props.nextFlight && (
        <PocketFlight tripId={props.tripId} flight={props.nextFlight} tripTimezone={tripTimezone} />
      )}
      {dueSoon.length > 0 && (
        <div className="pt-2 border-t border-gray-100 dark:border-dusk-700">
          <DeadlinesList deadlines={dueSoon} tripTimezone={tripTimezone} onOpenView={onOpenView} />
        </div>
      )}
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

function MemoriesCard({ tripId, totalPhotosCount, journalCount, onShare }: ChroniclePhasePanelProps) {
  return (
    <div className={`${cardClass} space-y-2.5 text-sm`}>
      <h3 className="eyebrow text-primary-700 dark:text-gold">Trip memories</h3>
      <div className="text-slate dark:text-dusk-400">
        <strong className="text-charcoal dark:text-white">{totalPhotosCount}</strong>{' '}
        {totalPhotosCount === 1 ? 'photo' : 'photos'} ·{' '}
        <strong className="text-charcoal dark:text-white">{journalCount}</strong>{' '}
        {journalCount === 1 ? 'journal entry' : 'journal entries'}
      </div>
      {tripId !== undefined && (
        <Link to={buildTripStoryUrl(tripId)} className="btn btn-secondary btn-sm w-full">
          Read the trip story
        </Link>
      )}
      <button type="button" onClick={onShare} className="btn btn-secondary btn-sm w-full">
        Share trip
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

/**
 * The phase's side card: booking deadlines and the Triage tray (Plan), Pocket reference (Go) or Trip memories (Relive).
 * Go and Relive also list the items with no day yet, in a disclosure that is left out when there are none.
 */
export default function ChroniclePhasePanel(props: ChroniclePhasePanelProps) {
  if (props.phase === 'plan') {
    return (
      <div className="space-y-3">
        {props.attention}
        <PlanTripSummary {...props} />
        <DeadlinesCard {...props} />
        <TriageTray {...props} />
      </div>
    );
  }
  if (props.phase === 'go') {
    return (
      <div className="space-y-3">
        <LocalClock tripTimezone={props.tripTimezone} />
        <PocketReference {...props} />
        <NoDayDisclosure {...props} />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {props.tripId !== undefined && props.dayKey && (
        <FromYourRouteCard tripId={props.tripId} dayKey={props.dayKey} tripTimezone={props.tripTimezone} />
      )}
      <MemoriesCard {...props} />
      {props.tripId !== undefined && <TripWrapUpPanelEntry tripId={props.tripId} />}
      <NoDayDisclosure {...props} />
    </div>
  );
}
