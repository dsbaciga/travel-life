import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import MarkdownRenderer from '../MarkdownRenderer';
import formatCurrency from '../../utils/formatCurrency';
import { formatDateOnly, formatTimeInTimezone } from '../../utils/timezone';
import { unscheduledTitle, type ChronicleBlock } from '../../utils/dayChronicle';

const TYPE_LABELS: Record<ChronicleBlock['entityType'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Food',
  journal: 'Journal',
  expense: 'Expense',
  custom: 'Custom',
};

export interface ChroniclePrintDay {
  /** YYYY-MM-DD. */
  day: string;
  /** 1-based position in the trip. */
  dayNumber: number;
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
}

/** An item's time for print: "start to end" when it has an end, each in its own zone. */
function printTimeLabel(block: ChronicleBlock): string {
  if (!block.time) return 'All day';
  const isTransport = block.entityType === 'transportation';
  const end = isTransport ? block.raw?.arrivalTime : block.raw?.endTime;
  if (!end) return formatTimeInTimezone(block.time, block.timezone);
  const endZone = (isTransport && block.raw?.endTimezone) || block.timezone;
  // One zone label when both ends share it; otherwise each end names its own.
  const sameZone = endZone === block.timezone;
  return `${formatTimeInTimezone(block.time, block.timezone, null, !sameZone)} to ${formatTimeInTimezone(end, endZone)}`;
}

/**
 * The paper version of the Chronicle: a day's blocks, or every day's, in the same print styles the
 * Timeline and Daily itineraries use. Each time is shown in its own item's zone.
 */
export function ChroniclePrintable({ tripTitle, tripTimezone, days, unscheduled = [], defaultCurrency }: ChroniclePrintableProps) {
  const single = days.length === 1 ? days[0] : null;
  const subtitle = single
    ? `Day ${single.dayNumber} · ${formatDateOnly(single.day)}`
    : days.length > 0
      ? `${formatDateOnly(days[0].day)} to ${formatDateOnly(days[days.length - 1].day)}`
      : '';

  return (
    <div className="print-itinerary" data-testid="chronicle-printable">
      <div className="print-header">
        <h1 className="print-title">{tripTitle}</h1>
        {subtitle && <p className="print-dates">{subtitle}</p>}
        <p className="print-timezone">Times are in each item's own time zone. Trip zone: {tripTimezone}</p>
      </div>

      {days.map(({ day, dayNumber, blocks }) => (
        <div key={day} className="print-day">
          <div className="print-day-header">
            <span className="print-day-number">Day {dayNumber}</span>
            <span className="print-day-date">{formatDateOnly(day)}</span>
          </div>
          {blocks.length === 0 ? (
            <div className="print-day-empty">Nothing planned.</div>
          ) : (
            <div className="print-day-items">
              {blocks.map((block) => (
                <div key={block.key} className="print-item">
                  <div className="print-item-header">
                    <span className="print-item-type">{TYPE_LABELS[block.entityType]}</span>
                    <span className="print-item-time">
                      {printTimeLabel(block)}
                    </span>
                  </div>
                  <div className="print-item-title">{block.title}</div>
                  {block.subtitle && <div className="print-item-subtitle">{block.subtitle}</div>}
                  {block.place?.name && (
                    <div className="print-item-detail">
                      Place: {block.place.name}
                      {block.endPlace?.name ? ` to ${block.endPlace.name}` : ''}
                    </div>
                  )}
                  {block.confirmationNumber && (
                    <div className="print-item-detail">Confirmation: {block.confirmationNumber}</div>
                  )}
                  {block.cost != null && block.cost > 0 && (
                    <div className="print-item-detail">
                      Cost: {formatCurrency(block.cost, block.currency || defaultCurrency)}
                    </div>
                  )}
                  {block.notes && (
                    <div className="print-item-notes">
                      <MarkdownRenderer content={block.notes} compact />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {unscheduled.length > 0 && (
        <div className="print-unscheduled">
          <div className="print-section-header">Not scheduled yet</div>
          <ul>
            {unscheduled.map((block) => (
              <li key={block.key}>
                {TYPE_LABELS[block.entityType]}: {unscheduledTitle(block)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export interface ChroniclePrintHostProps extends ChroniclePrintableProps {
  /** Called once the print dialog has closed, so the host can unmount. */
  onDone: () => void;
}

/**
 * Mounts the paper version under `.print-itinerary-wrapper` on document.body (the only thing the
 * print stylesheet leaves visible) and opens the print dialog once it is in the DOM. Mount it only
 * while printing so it never doubles up with the Timeline's own always-mounted itinerary.
 */
export default function ChroniclePrintHost({ onDone, ...printable }: ChroniclePrintHostProps) {
  useEffect(() => {
    const finish = () => onDone();
    window.addEventListener('afterprint', finish, { once: true });
    // Let the portal paint before the dialog snapshots the page.
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
    };
    // Runs once per mount: a new print request remounts the host.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div className="print-itinerary-wrapper">
      <ChroniclePrintable {...printable} />
    </div>,
    document.body
  );
}
