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
import type { TripPhase } from '../../hooks/useTripPhase';
import type { SavedLink } from '../../types/savedLink';
import type { BookingDeadline } from '../../types/bookingDeadline';
import type { TabId } from '../trip-detail/tripDetailTabs';
import { unscheduledTitle, type ChronicleBlock } from '../../utils/dayChronicle';
import { deadlineLabel, upcomingDeadlines } from '../../utils/chronicleDeadlines';
import { formatDateTimeInTimezone } from '../../utils/timezone';

const KIND_LABELS: Record<ChronicleBlock['entityType'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Food',
  journal: 'Journal',
  expense: 'Expense',
  custom: 'Custom',
};

export interface ChroniclePhasePanelProps {
  phase: TripPhase;
  /** Go: the trip, for refreshing its flights. */
  tripId?: number;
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
  /** The unscheduled item open in the Inspector, if any. */
  inspectedKey: string | null;
  /** Narrow screens have no side Inspector: this item's Inspector shows under its row. */
  inlineInspectKey: string | null;
  renderInspector: (block: ChronicleBlock) => ReactNode;
  onInspect: (block: ChronicleBlock) => void;
  onSchedule: (block: ChronicleBlock) => void;
  onUseSavedLink: (link: SavedLink) => void;
  onImportPdf: () => void;
  onOpenLegacyTab: (tab: TabId) => void;
  onShare: () => void;
  /** Plan only: shown above the Triage tray (the "things need attention" card). */
  attention?: ReactNode;
}

const cardClass =
  'rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5';
const rowClass =
  'p-2.5 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 flex items-center justify-between gap-2';
const pillButtonClass =
  'shrink-0 px-2 py-1 min-h-[32px] rounded-lg text-xs font-semibold bg-primary-600 dark:bg-gold text-white dark:text-navy-900';

/** Booking deadlines still ahead, soonest first, with a way into the Deadlines tab. */
function DeadlinesList({
  deadlines,
  tripTimezone,
  onOpenLegacyTab,
}: Pick<ChroniclePhasePanelProps, 'deadlines' | 'tripTimezone' | 'onOpenLegacyTab'>) {
  const upcoming = upcomingDeadlines(deadlines);
  return (
    <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 space-y-1.5" data-testid="chronicle-deadlines">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-charcoal dark:text-white">Booking deadlines</span>
        <button
          type="button"
          onClick={() => onOpenLegacyTab('deadlines')}
          className="font-semibold text-primary-600 dark:text-teal-300 hover:underline"
        >
          All deadlines →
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
        <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-600 dark:text-gold">
          Triage tray
        </h3>
        <button
          type="button"
          onClick={onImportPdf}
          className="text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
        >
          + Import PDF
        </button>
      </div>
      {unscheduled.length === 0 && savedLinks.length === 0 ? (
        <p className="text-xs text-slate dark:text-dusk-400 py-2">
          No unscheduled items or saved links. Import a PDF or save a link to fill this tray.
        </p>
      ) : (
        <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1" data-testid="triage-items">
          {unscheduled.map((block) => {
            const title = unscheduledTitle(block);
            return (
              <div key={block.key} className="space-y-2">
                <div
                  className={`${rowClass} ${inspectedKey === block.key ? 'border-primary-500 dark:border-gold' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onInspect(block)}
                    aria-label={`Open ${title}`}
                    aria-pressed={inspectedKey === block.key}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-[11px] font-semibold text-slate dark:text-dusk-400">
                      {KIND_LABELS[block.entityType]}
                    </div>
                    <div className="text-xs font-semibold text-charcoal dark:text-white truncate">{title}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSchedule(block)}
                    className={pillButtonClass}
                    title={`Schedule on ${dayLabel}`}
                    aria-label={`Schedule ${title} on ${dayLabel}`}
                  >
                    + {dayLabel}
                  </button>
                </div>
                {inlineInspectKey === block.key && (
                  <div className="lg:hidden rounded-2xl border border-primary-500/40 dark:border-gold/40 bg-cream dark:bg-navy-900 p-2">
                    {renderInspector(block)}
                  </div>
                )}
              </div>
            );
          })}
          {savedLinks.map((link) => (
            <div key={`sl-${link.id}`} className={rowClass}>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate dark:text-dusk-400">Saved link</div>
                <div className="text-xs font-semibold text-charcoal dark:text-white truncate">
                  {link.title || link.url}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUseSavedLink(link)}
                className={pillButtonClass}
                aria-label={`Add ${link.title || link.url} to ${dayLabel}`}
              >
                + {dayLabel}
              </button>
            </div>
          ))}
        </div>
      )}
      {unscheduled.some((block) => block.entityType === 'transportation') && (
        <p className="text-[11px] text-slate dark:text-dusk-400">
          Activities and custom items go on the day as all-day. Transport starts at 12:00 AM, so set its
          time in the Inspector.
        </p>
      )}
      <div className="text-xs">
        <DeadlinesList
          deadlines={props.deadlines}
          tripTimezone={props.tripTimezone}
          onOpenLegacyTab={props.onOpenLegacyTab}
        />
      </div>
    </div>
  );
}

/** Today's weather for the Pocket reference. Nothing when there is no forecast for today. */
function PocketWeather({ weather }: { weather: WeatherDisplay | undefined }) {
  const { formatTemperature } = useUnits();
  if (!hasWeatherTemperature(weather)) return null;
  const summary = weatherSummary(weather, (value) => formatTemperature(value));
  return (
    <div className="flex items-center justify-between gap-2" data-testid="pocket-weather">
      <span className="text-slate dark:text-dusk-400">Today</span>
      <span
        className="min-w-0 inline-flex items-center gap-1.5 font-semibold text-charcoal dark:text-white"
        title={summary}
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
  const route = from && to ? `${from} → ${to}` : 'Flight';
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
        <span className="font-semibold text-charcoal dark:text-white">Next flight</span>
        {tripId !== undefined && (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isSubmitting}
            className="font-semibold text-primary-600 dark:text-teal-300 hover:underline disabled:opacity-50 disabled:no-underline min-h-[32px]"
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
  const { tripTimezone, onOpenLegacyTab } = props;
  return (
    <div className={`${cardClass} space-y-2 text-xs`}>
      <div className="font-semibold uppercase tracking-wider text-primary-600 dark:text-gold">
        Pocket reference
      </div>
      <div className="flex justify-between">
        <span className="text-slate dark:text-dusk-400">Timezone</span>
        <span className="font-semibold text-charcoal dark:text-white">{tripTimezone}</span>
      </div>
      <PocketWeather weather={props.todayWeather} />
      {props.nextFlight && (
        <PocketFlight tripId={props.tripId} flight={props.nextFlight} tripTimezone={tripTimezone} />
      )}
      <DeadlinesList deadlines={props.deadlines} tripTimezone={tripTimezone} onOpenLegacyTab={onOpenLegacyTab} />
      <div className="pt-2 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => onOpenLegacyTab('emergency')}
          className="w-full py-2 px-3 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-left font-semibold text-charcoal dark:text-white"
        >
          Emergency card →
        </button>
        <button
          type="button"
          onClick={() => onOpenLegacyTab('local-norms')}
          className="w-full py-2 px-3 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-left font-semibold text-charcoal dark:text-white"
        >
          Local norms and tips →
        </button>
      </div>
    </div>
  );
}

function MemoriesCard({ totalPhotosCount, journalCount, onShare }: ChroniclePhasePanelProps) {
  return (
    <div className={`${cardClass} space-y-2.5 text-xs`}>
      <div className="font-semibold uppercase tracking-wider text-primary-600 dark:text-gold">
        Trip memories
      </div>
      <div className="text-slate dark:text-dusk-400">
        <strong className="text-charcoal dark:text-white">{totalPhotosCount}</strong> photos ·{' '}
        <strong className="text-charcoal dark:text-white">{journalCount}</strong> journal entries
      </div>
      <button type="button" onClick={onShare} className="btn btn-secondary w-full text-xs py-2">
        Share trip story
      </button>
    </div>
  );
}

/** The phase's side card: the Triage tray (Plan), Pocket reference (Go) or Trip memories (Relive). */
export default function ChroniclePhasePanel(props: ChroniclePhasePanelProps) {
  if (props.phase === 'plan') {
    return (
      <div className="space-y-3">
        {props.attention}
        <TriageTray {...props} />
      </div>
    );
  }
  if (props.phase === 'go') return <PocketReference {...props} />;
  return <MemoriesCard {...props} />;
}
