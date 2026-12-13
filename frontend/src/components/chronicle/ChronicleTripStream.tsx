import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { formatDateOnly } from '../../utils/timezone';
import ChronicleBlockRow, { ChronicleBlockList } from './ChronicleBlockRow';
import { useGapRenderer } from './useGapRenderer';
import { useNearViewport } from '../../hooks/useNearViewport';
import { useGapExtras } from './useGapExtras';
import type { TripPhase } from '../../hooks/useTripPhase';
import type { ActivityOpeningCheck } from '../../types/openingCheck';
import EmptyState from '../EmptyState';
import Icon from '../ui/Icon';
import ChronicleWeatherChip from './ChronicleWeatherChip';
import type { WeatherDisplay } from '../../types/weather';
import { checkAfterSunset, resolveDayZone } from '../../utils/chronicleDaylight';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';

export interface ChronicleTripStreamProps {
  /** Every day of the trip, in order. */
  days: string[];
  /** Each day's blocks, already narrowed by the lens. A day with no entry shows as empty. */
  blocksByDay: Map<string, ChronicleBlock[]>;
  /** The trip, for the travel time between a day's items. Without it only free time shows. */
  tripId?: number;
  /** Each day's blocks before the lens, so a hidden item never makes a gap look bigger. Defaults to `blocksByDay`. */
  gapBlocksByDay?: Map<string, ChronicleBlock[]>;
  /** Whether the viewer may change the trip (ideas for free time are offered only to them). */
  canEdit?: boolean;
  /** The trip's phase: ideas for free time are offered in Plan and Go. */
  phase?: TripPhase;
  /** The opening-hours note for an activity's row, as the day view shows it. */
  openingCheckFor?: (block: ChronicleBlock) => ActivityOpeningCheck | undefined;
  /** Overlap warnings per day: block key to the titles it clashes with. */
  overlapsByDay: Map<string, Map<string, string[]>>;
  todayKey: string | null;
  /** Each day's weather by `YYYY-MM-DD`. A day with no entry shows no weather chip. */
  weatherByDay?: Record<string, WeatherDisplay>;
  selectedDay: string;
  selectedKey: string | null;
  displayCurrency: string;
  /** The trip's time zone, so a row shows its zone only when it differs. */
  tripTimezone?: string;
  /** The viewer's home zone while "Show home time" is on; rows show their time there too. */
  homeTimezone?: string | null;
  /** Narrow screens have no side Details panel: this block's details show under its row. */
  inlineInspectKey: string | null;
  renderInspector: (block: ChronicleBlock) => ReactNode;
  onSelectBlock: (day: string, key: string) => void;
  /** Closes the inline Inspector on a narrow screen. */
  onCloseInline?: () => void;
  /** Show each block's notes, as the day view does in Relive. */
  showNotes?: boolean;
  /**
   * A day's label ("Day 3", "Before the trip"). Defaults to the day's place in `days`; the Chronicle
   * passes labels numbered from the trip's start date.
   */
  getDayLabel?: (day: string, index: number) => string;
  /** The count shown above the days ("8 days"). Defaults to the number of days listed. */
  dayCountLabel?: string;
  /** The trip's data is still loading or failed: an empty day says nothing rather than "Nothing planned." */
  dataPending?: boolean;
}

const EMPTY_BLOCKS: ChronicleBlock[] = [];

interface DaySectionProps {
  day: string;
  label: string;
  blocks: ChronicleBlock[];
  tripId?: number;
  canEdit: boolean;
  phase: TripPhase;
  openingCheckFor?: (block: ChronicleBlock) => ActivityOpeningCheck | undefined;
  gapBlocks: ChronicleBlock[];
  overlaps: Map<string, string[]> | undefined;
  collapsed: boolean;
  isToday: boolean;
  weather?: WeatherDisplay;
  isSelectedDay: boolean;
  selectedKey: string | null;
  displayCurrency: string;
  tripTimezone?: string;
  homeTimezone?: string | null;
  inlineInspectKey: string | null;
  renderInspector: (block: ChronicleBlock) => ReactNode;
  showNotes: boolean;
  dataPending: boolean;
  onToggle: (day: string) => void;
  onSelectBlock: (day: string, key: string) => void;
  onCloseInline?: () => void;
}

function DaySection({
  day,
  label,
  blocks,
  tripId,
  canEdit,
  phase,
  openingCheckFor,
  gapBlocks,
  overlaps,
  collapsed,
  isToday,
  weather,
  isSelectedDay,
  selectedKey,
  displayCurrency,
  tripTimezone,
  homeTimezone,
  inlineInspectKey,
  renderInspector,
  showNotes,
  dataPending,
  onToggle,
  onSelectBlock,
  onCloseInline,
}: DaySectionProps) {
  const overlapCount = overlaps?.size ?? 0;
  const resolveTz = useTimezoneResolver();
  const tripZone = resolveTz(tripTimezone);
  const dayZone = resolveDayZone(blocks, tripZone);
  // A collapsed day asks for no travel times.
  const gapExtras = useGapExtras(tripId ?? 0, day, canEdit, tripId ? phase : 'relive');
  // A day asks for its travel times only once it is near the screen: a 30-day trip opened whole
  // would otherwise fire a request per day at once.
  const [sectionRef, nearScreen] = useNearViewport<HTMLElement>();
  const renderGap = useGapRenderer(collapsed || !nearScreen ? undefined : tripId, gapBlocks, gapExtras);

  return (
    <section
      ref={sectionRef}
      aria-label={label}
      data-testid={`trip-day-${day}`}
      data-day={day}
      className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800"
    >
      <h3 className="sticky top-[calc(4rem+var(--trip-floating-header-h,0px))] sm:top-[calc(5rem+var(--trip-floating-header-h,0px))] z-10 m-0 rounded-t-2xl border-b border-gray-100 dark:border-dusk-700 bg-white/95 dark:bg-navy-800/95 backdrop-blur">
        <button
          type="button"
          onClick={() => onToggle(day)}
          aria-expanded={!collapsed}
          aria-controls={`trip-day-body-${day}`}
          className="focus-ring flex min-h-[44px] w-full items-center justify-between gap-2 rounded-t-2xl px-3.5 py-2 text-left"
        >
          <span className="min-w-0 flex items-center gap-2">
            <Icon
              name={collapsed ? 'chevronRight' : 'expand'}
              size={16}
              className="shrink-0 text-slate dark:text-dusk-400"
            />
            <span
              className={`truncate font-display text-base font-semibold ${
                isSelectedDay ? 'text-primary-700 dark:text-gold' : 'text-charcoal dark:text-white'
              }`}
            >
              {label} · {formatDateOnly(day)}
            </span>
            {isToday && (
              <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                Today
              </span>
            )}
          </span>
          <span className="shrink-0 flex items-center gap-2 text-xs text-slate dark:text-dusk-400">
            <ChronicleWeatherChip weather={weather} />
            {overlapCount > 0 && (
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                {overlapCount} overlapping
              </span>
            )}
            <span>
              {blocks.length} {blocks.length === 1 ? 'item' : 'items'}
            </span>
          </span>
        </button>
      </h3>

      {!collapsed && (
        <div id={`trip-day-body-${day}`} className="p-2.5">
          {blocks.length === 0 ? (
            dataPending ? null : <EmptyState.Compact message="Nothing planned." className="py-3" />
          ) : (
            <ChronicleBlockList
              blocks={blocks}
              renderGap={renderGap}
              renderRow={(block) => (
              <ChronicleBlockRow
                key={block.key}
                block={block}
                dayKey={day}
                isSelected={isSelectedDay && selectedKey === block.key}
                showNumber={false}
                showNotes={showNotes}
                displayCurrency={displayCurrency}
                tripTimezone={tripTimezone}
                homeTimezone={homeTimezone}
                overlapsWith={overlaps?.get(block.key)}
                openingCheck={openingCheckFor?.(block)}
                afterSunsetWarning={checkAfterSunset(block, weather, tripZone, day, dayZone)}
                onClick={() => onSelectBlock(day, block.key)}
                inlineInspector={isSelectedDay && inlineInspectKey === block.key ? renderInspector(block) : undefined}
                onCloseInline={onCloseInline}
              />
              )}
            />
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Every day of the trip in one continuous stream, each under a sticky day header. Blocks come
 * pre-built per day, so this only lays them out. Selecting a block reports its day too.
 */
export default function ChronicleTripStream({
  days,
  blocksByDay,
  tripId,
  canEdit = false,
  phase = 'relive',
  openingCheckFor,
  gapBlocksByDay,
  overlapsByDay,
  todayKey,
  weatherByDay,
  selectedDay,
  selectedKey,
  displayCurrency,
  tripTimezone,
  homeTimezone,
  inlineInspectKey,
  renderInspector,
  onSelectBlock,
  onCloseInline,
  showNotes = false,
  getDayLabel,
  dayCountLabel,
  dataPending = false,
}: ChronicleTripStreamProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const rootRef = useRef<HTMLDivElement>(null);

  // Bring the day that was on screen into view when the whole-trip view opens.
  useEffect(() => {
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-day="${selectedDay}"]`);
    el?.scrollIntoView?.({ block: 'start' });
    // Only on open; later day changes come from clicks inside this view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (day: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });

  const allCollapsed = days.length > 0 && collapsed.size >= days.length;

  return (
    <div ref={rootRef} className="space-y-3" data-testid="chronicle-trip-stream">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate dark:text-dusk-400">
          {dayCountLabel ?? `${days.length} ${days.length === 1 ? 'day' : 'days'}`}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCollapsed(new Set())}
            disabled={collapsed.size === 0}
            className="btn-link-sm"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(new Set(days))}
            disabled={allCollapsed}
            className="btn-link-sm"
          >
            Collapse all
          </button>
        </div>
      </div>

      {days.map((day, index) => (
        <DaySection
          key={day}
          day={day}
          label={getDayLabel ? getDayLabel(day, index) : `Day ${index + 1}`}
          blocks={blocksByDay.get(day) ?? []}
          tripId={tripId}
          canEdit={canEdit}
          phase={phase}
          openingCheckFor={openingCheckFor}
          gapBlocks={(gapBlocksByDay ?? blocksByDay).get(day) ?? EMPTY_BLOCKS}
          overlaps={overlapsByDay.get(day)}
          collapsed={collapsed.has(day)}
          isToday={day === todayKey}
          weather={weatherByDay?.[day]}
          isSelectedDay={day === selectedDay}
          selectedKey={day === selectedDay ? selectedKey : null}
          displayCurrency={displayCurrency}
          tripTimezone={tripTimezone}
          homeTimezone={homeTimezone}
          inlineInspectKey={day === selectedDay ? inlineInspectKey : null}
          renderInspector={renderInspector}
          showNotes={showNotes}
          dataPending={dataPending}
          onToggle={toggle}
          onSelectBlock={onSelectBlock}
          onCloseInline={onCloseInline}
        />
      ))}
    </div>
  );
}
