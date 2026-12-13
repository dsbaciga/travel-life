import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { formatTimeInTimezone, getTimezoneAbbreviation } from '../../utils/timezone';
import { homeTimeFor, type HomeTime } from '../../utils/chronicleHomeTime';
import { chronicleArrival, chronicleArrivalLabel } from '../../utils/chronicleArrival';
import formatCurrency from '../../utils/formatCurrency';
import MarkdownRenderer from '../MarkdownRenderer';
import Icon from '../ui/Icon';
import ChroniclePlaceChip from './ChroniclePlaceChip';
import ChronicleOverlapChip from './ChronicleOverlapChip';
import { ChronicleHoursChip } from './ChronicleHoursChip';
import { ChronicleDarkSkyChip } from './ChronicleDaylightLine';
import type { ActivityOpeningCheck } from '../../types/openingCheck';
import type { AfterSunsetWarning, DaylightMarker } from '../../utils/chronicleDaylight';
import FlightStatusBadge from '../FlightStatusBadge';
import { StarRatingDisplay } from '../ui/StarRating';
import { useIsDesktop } from './useIsDesktop';
import { CHRONICLE_TYPES, chronicleSubtitle, splitAlsoToday } from './chronicleTypes';

export interface ChronicleBlockRowProps {
  block: ChronicleBlock;
  /** The day the row sits on. Part of its `data-block-id`, so a stay's repeating blocks stay unique. */
  dayKey: string;
  /** Selected in Details, or ticked in Select mode. */
  isSelected: boolean;
  /**
   * Show the block's map-pin number. Only a block that is on the day's map gets one, so the
   * number always matches its pin. The whole-trip view leaves it out.
   */
  showNumber?: boolean;
  /** Show the block's notes (Markdown, clamped to three lines). */
  showNotes?: boolean;
  displayCurrency: string;
  /** The trip's time zone: a time is labelled with its zone only when the item's zone differs. */
  tripTimezone?: string;
  /** The viewer's home zone, set when "Show home time" is on: a time in another zone also shows at home. */
  homeTimezone?: string | null;
  /** Other items this one overlaps with, for the overlap chip. */
  overlapsWith?: string[];
  /** What the place's opening hours say about this visit, for the "Closed Mondays" chip. */
  openingCheck?: ActivityOpeningCheck | null;
  /** Dark-sky note when a timed outdoor activity starts near/after sunset or ends after dark. */
  afterSunsetWarning?: AfterSunsetWarning | null;
  /** Select mode: a checkbox in front of the row. */
  selectMode?: boolean;
  onToggleSelect?: (key: string) => void;
  /** Go phase: subtly de-emphasize blocks that have already completed today. */
  dimmed?: boolean;
  onClick: () => void;
  /** Narrow screens have no side Details panel: when set, it shows under the row. */
  inlineInspector?: ReactNode;
  onCloseInline?: () => void;
}

/** Time of day on one line, plus the zone when it is not the trip's, plus the home time when asked for. */
function rowTime(
  block: ChronicleBlock,
  tripTimezone?: string,
  homeTimezone?: string | null
): { time: string; zone: string | null; home: HomeTime | null } | null {
  if (!block.time) return null;
  const time = formatTimeInTimezone(block.time, block.timezone, null, false);
  const zone =
    tripTimezone && block.timezone && block.timezone !== tripTimezone
      ? getTimezoneAbbreviation(block.timezone, new Date(block.time))
      : null;
  return { time, zone, home: homeTimeFor(block.time, block.timezone, homeTimezone) };
}

/**
 * A day's blocks: timed items first, then the ones with no time (expenses, meals with only a day,
 * ongoing stays) under an "Also today" heading.
 */
export function ChronicleBlockList({
  blocks,
  renderRow,
  renderGap,
  nowLineIndex = null,
  nowMs = null,
  renderNowLine,
  daylightMarkers,
  renderDaylightMarker,
  className = 'space-y-2',
}: {
  blocks: ChronicleBlock[];
  renderRow: (block: ChronicleBlock) => ReactNode;
  /**
   * Drawn directly above a timed row: what happens between the item before it and this one, so
   * rows that take no time (a hotel check-in) cannot sit between the connector and the item it
   * leads to. Gets the keys of the timed rows on screen.
   */
  renderGap?: (block: ChronicleBlock, shownKeys: ReadonlySet<string>) => ReactNode;
  /** Index in the timed list before which the Go-phase Now-Line renders. */
  nowLineIndex?: number | null;
  /** Current timestamp in ms for ordering same-slot daylight markers relative to the Now-Line. */
  nowMs?: number | null;
  renderNowLine?: () => ReactNode;
  /** Chronological daylight markers (Sunrise, Golden Hour, Sunset) keyed to `timed` indexes. */
  daylightMarkers?: readonly DaylightMarker[];
  renderDaylightMarker?: (marker: DaylightMarker) => ReactNode;
  className?: string;
}) {
  const { timed, alsoToday } = splitAlsoToday(blocks);
  const timedKeys = new Set(timed.map((block) => block.key));
  const renderSlotMarkersAndNowLine = (slotIndex: number, slotMarkers: readonly DaylightMarker[]) => {
    const showNow = nowLineIndex === slotIndex && Boolean(renderNowLine);
    const renderMarkerItem = (marker: DaylightMarker) => (
      <li key={`daylight-${marker.kind}`} role="presentation">
        {renderDaylightMarker!(marker)}
      </li>
    );

    if (showNow && nowMs != null) {
      const beforeNow = slotMarkers.filter((marker) => marker.ms < nowMs);
      const afterNow = slotMarkers.filter((marker) => marker.ms >= nowMs);
      return (
        <>
          {beforeNow.map(renderMarkerItem)}
          <li role="presentation">{renderNowLine!()}</li>
          {afterNow.map(renderMarkerItem)}
        </>
      );
    }

    return (
      <>
        {slotMarkers.map(renderMarkerItem)}
        {showNow && <li role="presentation">{renderNowLine!()}</li>}
      </>
    );
  };
  const renderTimed = () => (
    <ul role="list" className="space-y-2">
      {timed.map((block, index) => {
        const slotMarkers =
          daylightMarkers && renderDaylightMarker
            ? daylightMarkers.filter((marker) => marker.insertBeforeIndex === index)
            : [];
        return (
          <Fragment key={block.key}>
            {renderSlotMarkersAndNowLine(index, slotMarkers)}
            {/* The gap stays inside this item's li, directly above the item it leads to, even when
                the Now-Line sits just before it. */}
            <li className="space-y-2">
              {renderGap?.(block, timedKeys)}
              {renderRow(block)}
            </li>
          </Fragment>
        );
      })}
      {renderSlotMarkersAndNowLine(
        timed.length,
        daylightMarkers && renderDaylightMarker
          ? daylightMarkers.filter((marker) => marker.insertBeforeIndex >= timed.length)
          : []
      )}
    </ul>
  );
  const renderUntimed = (list: ChronicleBlock[]) => (
    <ul role="list" className="space-y-2">
      {list.map((block) => (
        <li key={block.key} className="space-y-2">
          {renderRow(block)}
        </li>
      ))}
    </ul>
  );
  return (
    <div className={className}>
      {timed.length > 0 && renderTimed()}
      {alsoToday.length > 0 && (
        <div role="group" aria-label="Also today" data-testid="also-today" className="space-y-2">
          {timed.length > 0 && <div className="eyebrow pt-2 text-slate dark:text-dusk-400">Also today</div>}
          {renderUntimed(alsoToday)}
        </div>
      )}
    </div>
  );
}

/**
 * One block of a day, as the day view and the whole-trip view both show it.
 */
export default function ChronicleBlockRow({
  block,
  dayKey,
  isSelected,
  showNumber = true,
  showNotes = false,
  displayCurrency,
  tripTimezone,
  homeTimezone,
  overlapsWith,
  openingCheck,
  afterSunsetWarning,
  selectMode = false,
  onToggleSelect,
  dimmed = false,
  onClick,
  inlineInspector,
  onCloseInline,
}: ChronicleBlockRowProps) {
  const type = CHRONICLE_TYPES[block.entityType];
  const time = rowTime(block, tripTimezone, homeTimezone);
  const subtitle = chronicleSubtitle(block);
  const arrival = chronicleArrival(block, tripTimezone);
  const hasCost = block.cost != null && block.cost > 0;
  const showPin = showNumber && block.point !== null;
  const inlineId = `inline-details-${dayKey}-${block.key}`;
  // Where Details opens decides what the row announces: under the row (a phone) it is a disclosure
  // button; beside the list (desktop) it marks the row Details is showing.
  const isDesktop = useIsDesktop();
  const expandsInline = !selectMode && !isDesktop;
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Closing the inline panel removes the control that had focus; put it back on the row.
  const inlineOpen = Boolean(inlineInspector);
  const wasInlineOpen = useRef(false);
  useEffect(() => {
    if (wasInlineOpen.current && !inlineOpen) {
      const active = document.activeElement;
      if (!active || active === document.body) triggerRef.current?.focus();
    }
    wasInlineOpen.current = inlineOpen;
  }, [inlineOpen]);

  return (
    <Fragment>
      <div
        data-block-id={`${dayKey}|${block.key}`}
        className={`flex items-start gap-3 rounded-2xl border bg-white p-3.5 transition-all dark:bg-navy-800 ${
          isSelected
            ? 'border-primary-500 shadow-sm dark:border-gold'
            : 'border-gray-200 hover:border-primary-300 dark:border-dusk-700 dark:hover:border-dusk-500'
        } ${dimmed && !isSelected ? 'opacity-70 hover:opacity-100' : ''}`}
      >
        {selectMode && (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect?.(block.key)}
            className="focus-ring mt-1 h-4 w-4 shrink-0 rounded accent-primary-600 dark:accent-gold"
            aria-label={`Select ${block.title}`}
          />
        )}
        <button
          ref={triggerRef}
          type="button"
          onClick={onClick}
          aria-current={!selectMode && !expandsInline && isSelected ? 'true' : undefined}
          aria-expanded={expandsInline ? inlineOpen : undefined}
          aria-controls={expandsInline && inlineOpen ? inlineId : undefined}
          className="focus-ring flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left"
        >
          <div className={`flex shrink-0 flex-col items-end ${homeTimezone ? 'w-[6rem]' : 'w-[4.75rem]'}`}>
            {time && (
              <>
                <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-charcoal dark:text-white">
                  {time.time}
                </span>
                {time.zone && (
                  <span className="whitespace-nowrap text-xs tabular-nums text-slate dark:text-dusk-400">{time.zone}</span>
                )}
                {time.home && (
                  <span
                    data-testid="home-time"
                    className="mt-0.5 whitespace-nowrap text-xs tabular-nums text-slate dark:text-dusk-400"
                  >
                    <span className="sr-only">Home time: </span>
                    {time.home.time} {time.home.zone}
                  </span>
                )}
              </>
            )}
            {showPin && (
              <span
                title={`Map pin ${block.number}`}
                className={`mt-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                  isSelected
                    ? 'bg-primary-600 text-white dark:bg-gold dark:text-navy-900'
                    : 'border border-gray-200 bg-cream text-slate dark:border-dusk-700 dark:bg-navy-900 dark:text-dusk-300'
                }`}
              >
                <span className="sr-only">{`Map pin ${block.number}`}</span>
                <span aria-hidden="true">{block.number}</span>
              </span>
            )}
          </div>

          <span
            aria-hidden="true"
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${type.badge} ${
              isSelected ? 'ring-2 ring-primary-500/50 dark:ring-gold/50' : ''
            }`}
          >
            <Icon name={type.icon} size={16} />
          </span>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="sr-only">{type.label}: </span>
                <span className="block truncate font-display text-base font-semibold text-charcoal dark:text-white">
                  {block.title}
                </span>
              </div>
              {hasCost && (
                <span className="shrink-0 text-sm font-semibold tabular-nums text-slate dark:text-dusk-300">
                  {formatCurrency(block.cost as number, block.currency || displayCurrency)}
                </span>
              )}
            </div>

            {subtitle && <p className="truncate text-sm text-slate dark:text-dusk-400">{subtitle}</p>}

            {arrival && (
              <p className="text-sm tabular-nums text-slate dark:text-dusk-300">
                Arrives {chronicleArrivalLabel(arrival)}
              </p>
            )}

            {showNotes && block.notes && (
              <div className="journal-prose line-clamp-3 overflow-hidden pt-1 text-charcoal dark:text-warm-gray">
                <MarkdownRenderer content={block.notes} compact />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate dark:text-dusk-400">
              {block.rating != null && <StarRatingDisplay value={block.rating} />}
              {block.confirmationNumber && (
                <span className="tabular-nums">Confirmation number {block.confirmationNumber}</span>
              )}
              <ChronicleOverlapChip with={overlapsWith} />
              <ChronicleHoursChip check={openingCheck} />
              {!selectMode && <ChronicleDarkSkyChip warning={afterSunsetWarning} />}
              <ChroniclePlaceChip place={block.place} endPlace={block.endPlace} />
              <FlightStatusBadge flightTracking={block.flightTracking} compact />
            </div>
          </div>
        </button>
      </div>
      {inlineInspector && (
        <div
          id={inlineId}
          className="space-y-2 rounded-2xl border border-gray-200 bg-cream p-2 dark:border-dusk-700 dark:bg-navy-900 lg:hidden"
        >
          {onCloseInline && (
            <div className="flex justify-end">
              <button type="button" onClick={onCloseInline} className="btn-link-sm">
                Close details
              </button>
            </div>
          )}
          {inlineInspector}
        </div>
      )}
    </Fragment>
  );
}
