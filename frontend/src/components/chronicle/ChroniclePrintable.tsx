import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import MarkdownRenderer from '../MarkdownRenderer';
import { useShowBudget } from '../../hooks/useShowBudget';
import formatCurrency from '../../utils/formatCurrency';
import { formatDateOnly, formatTimeInTimezone, getTimezoneAbbreviation } from '../../utils/timezone';
import { unscheduledTitle, type ChronicleBlock } from '../../utils/dayChronicle';
import { chronicleArrival, chronicleArrivalLabel } from '../../utils/chronicleArrival';
import { chronicleSubtitle, chronicleTypeLabel, splitAlsoToday } from './chronicleTypes';
import { friendlyZoneLabel } from './chronicleOptions';
import PrintMiniMap from './PrintMiniMap';

export interface ChroniclePrintDay {
  /** YYYY-MM-DD. */
  day: string;
  /** 1-based day of the trip, or null for a day before or after it. */
  dayNumber: number | null;
  /** Shown in place of "Day N", e.g. "Before the trip". */
  dayLabel?: string;
  blocks: ChronicleBlock[];
}

export interface ChroniclePrintableProps {
  tripTitle: string;
  tripTimezone: string;
  days: ChroniclePrintDay[];
  /** Items with no day yet, listed after the last day. Omit for a single-day print. */
  unscheduled?: ChronicleBlock[];
  /** Currency for a cost that has none of its own. */
  defaultCurrency: string;
  /** Print a full-width map under each day's heading, with a pin for each of its mapped items. */
  showMaps?: boolean;
}

/** Most pins one day's map carries: the static-map URL grows with every pin. */
const MAX_MAP_PINS = 25;

/** A day's mapped blocks as pins (a transport's start and end both count). */
function dayMapPoints(blocks: ChronicleBlock[]) {
  const points: Array<{ latitude: number; longitude: number }> = [];
  for (const block of blocks) {
    if (block.point) points.push(block.point);
    if (block.endPoint) points.push(block.endPoint);
  }
  return points.slice(0, MAX_MAP_PINS);
}

/** One instant for print, with the zone abbreviation only when the zone is not the trip's. */
function timeInZone(iso: string, zone: string, tripTimezone: string): string {
  const time = formatTimeInTimezone(iso, zone, null, false);
  return zone && zone !== tripTimezone ? `${time} ${getTimezoneAbbreviation(zone, new Date(iso))}` : time;
}

/**
 * A timed item's time for print: "start to end" when it has an end, each in its own zone. A zone is
 * named only when it differs from the trip's, and an arrival's day when it is past midnight, as on screen. Untimed items have no time text, except a
 * real all-day activity (it has a start but is flagged all day), which says "All day".
 */
function printTimeLabel(block: ChronicleBlock, tripTimezone: string): string | null {
  if (!block.time) {
    const isTimedKind = block.entityType === 'activity' || block.entityType === 'custom';
    return isTimedKind && block.raw?.start ? 'All day' : null;
  }
  const start = timeInZone(block.time, block.timezone, tripTimezone);
  const arrival = chronicleArrival(block, tripTimezone);
  if (arrival) return `${start} to ${chronicleArrivalLabel(arrival)}`;
  const end = block.entityType === 'transportation' ? null : block.raw?.endTime;
  return end ? `${start} to ${timeInZone(end, block.timezone, tripTimezone)}` : start;
}

/**
 * The paper version of the Chronicle: a day's blocks, or every day's, in the same print styles the
 * Timeline and Daily itineraries use. Each time is shown in its own item's zone.
 */
export function ChroniclePrintable({
  tripTitle,
  tripTimezone,
  days,
  unscheduled = [],
  defaultCurrency,
  showMaps = false,
}: ChroniclePrintableProps) {
  const showCosts = useShowBudget();
  const labelFor = (d: ChroniclePrintDay) => d.dayLabel ?? (d.dayNumber != null ? `Day ${d.dayNumber}` : '');
  const single = days.length === 1 ? days[0] : null;
  const subtitle = single
    ? [labelFor(single), formatDateOnly(single.day)].filter(Boolean).join(' · ')
    : days.length > 0
      ? `${formatDateOnly(days[0].day)} to ${formatDateOnly(days[days.length - 1].day)}`
      : '';

  const renderItem = (block: ChronicleBlock) => {
    const time = printTimeLabel(block, tripTimezone);
    const subtitle = chronicleSubtitle(block);
    return (
      <div key={block.key} className="print-item">
        <div className="print-item-header">
          <span className="print-item-type">{chronicleTypeLabel(block.entityType)}</span>
          {time && <span className="print-item-time">{time}</span>}
        </div>
        <div className="print-item-title">{block.title}</div>
        {subtitle && <div className="print-item-subtitle">{subtitle}</div>}
        {block.place?.name && (
          <div className="print-item-detail">
            Place: {block.place.name}
            {block.endPlace?.name ? ` to ${block.endPlace.name}` : ''}
          </div>
        )}
        {block.confirmationNumber && (
          <div className="print-item-detail">Confirmation number: {block.confirmationNumber}</div>
        )}
        {showCosts && block.cost != null && block.cost > 0 && (
          <div className="print-item-detail">Cost: {formatCurrency(block.cost, block.currency || defaultCurrency)}</div>
        )}
        {block.notes && (
          <div className="print-item-notes">
            <MarkdownRenderer content={block.notes} compact />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="print-itinerary print-chronicle" data-testid="chronicle-printable">
      <div className="print-header">
        <h1 className="print-title">{tripTitle}</h1>
        {subtitle && <p className="print-dates">{subtitle}</p>}
        <p className="print-timezone">Times are in each item's own time zone. Trip zone: {friendlyZoneLabel(tripTimezone)}</p>
      </div>

      {days.map((printDay) => {
        const { day, blocks } = printDay;
        const { timed, alsoToday } = splitAlsoToday(blocks);
        const [firstPin, ...otherPins] = showMaps ? dayMapPoints(blocks) : [];
        return (
        <div key={day} className="print-day">
          <div className="print-day-header">
            <span className="print-day-number">{labelFor(printDay)}</span>
            <span className="print-day-date">{formatDateOnly(day)}</span>
          </div>
          {firstPin && (
            <div className="print-item-map" data-testid="print-day-map">
              <PrintMiniMap
                latitude={firstPin.latitude}
                longitude={firstPin.longitude}
                extraPoints={otherPins}
                label={labelFor(printDay) || formatDateOnly(day) || undefined}
                loading="eager"
              />
            </div>
          )}
          {blocks.length === 0 ? (
            <div className="print-day-empty">Nothing planned.</div>
          ) : (
            <div className="print-day-items">
              {timed.map(renderItem)}
              {alsoToday.length > 0 && (
                <>
                  {timed.length > 0 && <div className="print-also-today">Also today</div>}
                  {alsoToday.map(renderItem)}
                </>
              )}
            </div>
          )}
        </div>
        );
      })}

      {unscheduled.length > 0 && (
        <div className="print-unscheduled">
          <div className="print-section-header">No day yet</div>
          <ul>
            {unscheduled.map((block) => (
              <li key={block.key}>
                {chronicleTypeLabel(block.entityType)}: {unscheduledTitle(block)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * The paper version under `.print-itinerary-wrapper` on document.body, the only thing the print
 * stylesheet leaves visible (it hides `#root`). Kept mounted for the view on screen, like the
 * Timeline's own wrapper, so a browser print (Ctrl+P, "Save as PDF") produces the itinerary instead
 * of a blank page. It stays hidden on screen.
 */
export function ChroniclePrintMount(printable: ChroniclePrintableProps) {
  return createPortal(
    <div className="print-itinerary-wrapper">
      <ChroniclePrintable {...printable} />
    </div>,
    document.body
  );
}

/** How long a print waits for its map images before printing without them. */
export const MAP_LOAD_TIMEOUT_MS = 8000;

/** One promise per print-map tile that is still loading; each resolves on load or on error. */
function pendingMapImages(): Promise<void>[] {
  return Array.from(document.querySelectorAll<HTMLImageElement>('.print-itinerary-wrapper img.print-mini-map-tile'))
    .filter((img) => !img.complete)
    .map(
      (img) =>
        new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        })
    );
}

export interface ChroniclePrintHostProps extends ChroniclePrintableProps {
  /** Called once the print dialog has closed, so the host can unmount. */
  onDone: () => void;
}

/**
 * Mounts the paper version for a Print menu choice and opens the print dialog once it is in the DOM.
 * Render it instead of the always-mounted {@link ChroniclePrintMount}, never beside it, so two
 * itineraries never print.
 */
export default function ChroniclePrintHost({ onDone, ...printable }: ChroniclePrintHostProps) {
  useEffect(() => {
    const finish = () => onDone();
    window.addEventListener('afterprint', finish, { once: true });
    let cancelled = false;
    let frame = 0;
    // Let the portal paint before the dialog snapshots the page. Map images come over the network,
    // so they get a moment to load first (a failed or slow one must not block printing).
    const pending = pendingMapImages();
    if (pending.length === 0) {
      frame = requestAnimationFrame(() => window.print());
    } else {
      const timeout = new Promise((resolve) => setTimeout(resolve, MAP_LOAD_TIMEOUT_MS));
      void Promise.race([Promise.all(pending), timeout]).then(() => {
        if (cancelled) return;
        frame = requestAnimationFrame(() => window.print());
      });
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
    };
    // Runs once per mount: a new print request remounts the host.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <ChroniclePrintMount {...printable} />;
}
