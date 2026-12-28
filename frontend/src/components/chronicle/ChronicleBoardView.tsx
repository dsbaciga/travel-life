import { useMemo } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { unscheduledTitle } from '../../utils/dayChronicle';
import type { DayRailSummary } from '../../utils/chronicleDaySummary';
import type { WeatherDisplay } from '../../types/weather';
import { computeDayPacing, PACING_DISPLAY } from '../../utils/chroniclePacing';
import { rowTime } from '../../utils/chronicleRowTime';
import { formatMinutes } from '../../utils/dayGaps';
import { canUnschedule } from '../../utils/chronicleSchedule';
import { formatDateOnly } from '../../utils/timezone';
import { useShowBudget } from '../../hooks/useShowBudget';
import formatCurrency from '../../utils/formatCurrency';
import { useUnits } from '../../hooks/useUnits';
import Icon from '../ui/Icon';
import ChronicleDraggable, { type ChronicleDragData } from './ChronicleDraggable';
import { BOARD_SCROLLER_ATTRIBUTE, BOARD_TRIAGE_DROP_ID } from './boardCollision';
import { CHRONICLE_TYPES, chronicleSubtitle } from './chronicleTypes';

/** Triage column width plus the gap, so a scrolled-to day is not left under the sticky column. */
const TRIAGE_CLEARANCE_PX = 296;

/** Special drop target id used when dragging a scheduled item back to the Triage column. */
export const BOARD_TRIAGE_TARGET = '__triage__';

export interface ChronicleBoardViewProps {
  days: string[];
  /** Lens-filtered blocks to render in each day column. */
  blocksByDay: ReadonlyMap<string, ChronicleBlock[]>;
  /** Unfiltered blocks per day for consistent pacing calculation even while a lens is active. */
  allBlocksByDay?: ReadonlyMap<string, ChronicleBlock[]>;
  overlapsByDay: ReadonlyMap<string, Map<string, string[]>>;
  unscheduled: ChronicleBlock[];
  /** Total unfiltered unscheduled count, so Triage can indicate when items are hidden by a lens. */
  totalUnscheduledCount?: number;
  summaries: ReadonlyMap<string, DayRailSummary>;
  weatherByDay: Record<string, WeatherDisplay>;
  todayKey: string | null;
  selectedBlock: { day: string | null; key: string } | null;
  displayCurrency: string;
  canEdit: boolean;
  dragEnabled: boolean;
  getDayLabel: (day: string) => string;
  /** Footer text of a day column in full: "Add to Day 4", "Add to Dec 3". */
  getDayAddLabel: (day: string) => string;
  /** The trip's time zone: a time is labelled with its zone only when the item's zone differs. */
  tripTimezone?: string;
  /** The viewer's home zone, set when "Show home time" is on. */
  homeTimezone?: string | null;
  /** The trip's items are still loading or failed to load, so an empty column says nothing. */
  dataPending?: boolean;
  /** The card being dragged, so a column only lights up where the drop would do something. */
  activeDrag?: ChronicleDragData | null;
  onInspectBlock: (day: string | null, block: ChronicleBlock) => void;
  onOpenDay: (day: string) => void;
  onAddToDay: (day: string) => void;
  onAddNoDay: () => void;
}

function BoardCard({
  block,
  dayKey,
  isSelected,
  hasOverlap,
  displayCurrency,
  tripTimezone,
  homeTimezone,
  dragEnabled,
  onClick,
}: {
  block: ChronicleBlock;
  dayKey: string | null;
  isSelected: boolean;
  hasOverlap: boolean;
  displayCurrency: string;
  tripTimezone?: string;
  homeTimezone?: string | null;
  dragEnabled: boolean;
  onClick: () => void;
}) {
  const type = CHRONICLE_TYPES[block.entityType];
  // An item with no day has no time to show, whatever the builder marks it as.
  const time = dayKey !== null && !block.allDay ? rowTime(block, tripTimezone, homeTimezone) : null;
  const fallbackLabel = dayKey !== null && block.allDay ? 'All day' : type.label;
  const title = dayKey === null ? unscheduledTitle(block) : block.title;
  const subtitle = chronicleSubtitle(block);
  const hasCost = useShowBudget() && block.cost != null && block.cost > 0;
  const isStaying = block.entityType === 'lodging' && block.stayRole === 'staying';

  return (
    <ChronicleDraggable
      id={dayKey === null ? `board-triage:${block.key}` : `board-stream:${dayKey}:${block.key}`}
      data={{
        source: dayKey === null ? 'triage' : 'stream',
        block,
        fromDay: dayKey,
      }}
      disabled={!dragEnabled || isStaying}
    >
      <button
        type="button"
        onClick={onClick}
        aria-current={isSelected ? 'true' : undefined}
        className={`focus-ring group flex w-full flex-col gap-1.5 rounded-xl border bg-white p-2.5 text-left transition-all dark:bg-navy-800 ${
          isSelected
            ? 'border-primary-500 shadow-sm ring-1 ring-primary-500/30 dark:border-gold dark:ring-gold/30'
            : 'border-gray-200 hover:border-primary-300 dark:border-dusk-700 dark:hover:border-dusk-500'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-2 text-xs">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate dark:text-dusk-300">
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${type.badge}`}
              aria-hidden="true"
            >
              <Icon name={type.icon} size={13} />
            </span>
            <span className="flex min-w-0 items-baseline gap-1 tabular-nums">
              <span className="truncate">{time?.time ?? fallbackLabel}</span>
              {time?.zone && <span className="shrink-0 font-normal text-slate dark:text-dusk-400">{time.zone}</span>}
              {time?.home && (
                <span data-testid="home-time" className="truncate font-normal text-slate dark:text-dusk-400">
                  <span className="sr-only">Home time: </span>
                  {time.home.time} {time.home.zone}
                </span>
              )}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {hasOverlap && (
              <span
                title="Overlaps with another item"
                className="h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400"
              >
                <span className="sr-only">Overlaps with another item</span>
              </span>
            )}
            {hasCost && (
              <span className="tabular-nums text-[11px] font-medium text-slate dark:text-dusk-400">
                {formatCurrency(block.cost!, block.currency || displayCurrency)}
              </span>
            )}
          </span>
        </div>

        <div className="line-clamp-2 font-display text-sm font-semibold leading-snug text-charcoal dark:text-white">
          {title}
        </div>

        {(block.place?.name || subtitle) && (
          <div className="truncate text-xs text-slate dark:text-dusk-400">
            {block.place?.name ?? subtitle}
          </div>
        )}
      </button>
    </ChronicleDraggable>
  );
}

function TriageBoardColumn({
  unscheduled,
  totalUnscheduledCount,
  selectedBlock,
  displayCurrency,
  tripTimezone,
  homeTimezone,
  canEdit,
  dragEnabled,
  dataPending,
  activeDrag,
  onInspect,
  onAddNoDay,
}: {
  unscheduled: ChronicleBlock[];
  totalUnscheduledCount: number;
  selectedBlock: { day: string | null; key: string } | null;
  displayCurrency: string;
  tripTimezone?: string;
  homeTimezone?: string | null;
  canEdit: boolean;
  dragEnabled: boolean;
  dataPending: boolean;
  activeDrag: ChronicleDragData | null;
  onInspect: (block: ChronicleBlock) => void;
  onAddNoDay: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: BOARD_TRIAGE_DROP_ID,
    data: { targetDay: BOARD_TRIAGE_TARGET },
    disabled: !dragEnabled,
  });
  // The column stays a drop target for items it cannot take, so such a drop is refused here
  // instead of landing on the day beneath it; it just does not light up.
  const acceptsDrag = Boolean(activeDrag && activeDrag.fromDay !== null && canUnschedule(activeDrag.block));
  const highlighted = isOver && acceptsDrag;
  const itemWord = (count: number) => (count === 1 ? 'item' : 'items');

  const hiddenByFilter = totalUnscheduledCount > 0 && unscheduled.length === 0;

  return (
    <section
      ref={setNodeRef}
      aria-label="No day yet"
      data-testid="board-column-triage"
      className={`sticky start-0 z-10 flex max-h-[calc(100vh-14rem)] w-[276px] shrink-0 flex-col rounded-2xl border bg-parchment/95 backdrop-blur transition-all dark:bg-navy-900/95 ${
        highlighted
          ? 'border-primary-500 ring-2 ring-primary-500/40 dark:border-gold dark:ring-gold/40'
          : 'border-gray-200 dark:border-dusk-700'
      }`}
    >
      <header className="flex items-center justify-between gap-2 border-b border-gray-200/80 px-3.5 py-2.5 dark:border-dusk-700">
        <div>
          <h3 className="font-display text-sm font-bold text-charcoal dark:text-white">
            No day yet
          </h3>
          <p className="text-[11px] text-slate dark:text-dusk-400">
            {dataPending && unscheduled.length === 0
              ? ''
              : `${unscheduled.length} ${itemWord(unscheduled.length)}`}
            {dragEnabled ? `${dataPending && unscheduled.length === 0 ? '' : ' · '}drag onto a day` : ''}
          </p>
        </div>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {unscheduled.length === 0 ? (
          dataPending && !hiddenByFilter ? null : (
            <p className="rounded-xl border border-dashed border-gray-300/80 px-3 py-6 text-center text-xs text-slate dark:border-dusk-700 dark:text-dusk-400">
              {hiddenByFilter
                ? `${totalUnscheduledCount} ${itemWord(totalUnscheduledCount)} hidden by current filter.`
                : dragEnabled
                  ? 'Drop an item here to take it off its day, or add one below.'
                  : 'Nothing with no day yet.'}
            </p>
          )
        ) : (
          unscheduled.map((block) => (
            <BoardCard
              key={block.key}
              block={block}
              dayKey={null}
              isSelected={selectedBlock?.day === null && selectedBlock?.key === block.key}
              hasOverlap={false}
              displayCurrency={displayCurrency}
              tripTimezone={tripTimezone}
              homeTimezone={homeTimezone}
              dragEnabled={dragEnabled}
              onClick={() => onInspect(block)}
            />
          ))
        )}
      </div>

      {canEdit && (
        <footer className="border-t border-gray-200/80 p-2 dark:border-dusk-700">
          <button
            type="button"
            onClick={onAddNoDay}
            className="btn-ghost-sm w-full justify-center text-xs"
          >
            <Icon name="add" size={15} />
            Add item with no day
          </button>
        </footer>
      )}
    </section>
  );
}

function DayBoardColumn({
  day,
  label,
  blocks,
  unfilteredBlocks,
  overlaps,
  summary,
  weather,
  isToday,
  selectedBlock,
  displayCurrency,
  tripTimezone,
  homeTimezone,
  canEdit,
  dragEnabled,
  dataPending,
  activeDrag,
  addLabel,
  onInspectBlock,
  onOpenDay,
  onAddToDay,
}: {
  day: string;
  label: string;
  addLabel: string;
  blocks: ChronicleBlock[];
  unfilteredBlocks: ChronicleBlock[];
  overlaps: Map<string, string[]> | undefined;
  summary: DayRailSummary | undefined;
  weather: WeatherDisplay | undefined;
  isToday: boolean;
  selectedBlock: { day: string | null; key: string } | null;
  displayCurrency: string;
  tripTimezone?: string;
  homeTimezone?: string | null;
  canEdit: boolean;
  dragEnabled: boolean;
  dataPending: boolean;
  activeDrag: ChronicleDragData | null;
  onInspectBlock: (block: ChronicleBlock) => void;
  onOpenDay: () => void;
  onAddToDay: () => void;
}) {
  const { formatTemperature } = useUnits();
  const { setNodeRef, isOver } = useDroppable({
    id: `board-day:${day}`,
    data: { targetDay: day },
    disabled: !dragEnabled,
  });

  // The summary is built from the day's unfiltered blocks, so a lens filter doesn't misreport day load.
  const pacing = useMemo(() => computeDayPacing(unfilteredBlocks), [unfilteredBlocks]);
  const pacingLevel = summary?.pacingLevel ?? pacing.level;
  const pacingMeta = pacingLevel !== 'empty' ? PACING_DISPLAY[pacingLevel] : null;
  const stopCount = summary?.itemCount ?? pacing.stopCount;
  // A card dropped on its own day does nothing, so that day does not light up for it.
  const highlighted = isOver && !(activeDrag?.source === 'stream' && activeDrag.fromDay === day);
  const overlapCount = overlaps?.size ?? 0;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${label}, ${formatDateOnly(day)}`}
      data-testid={`board-column-${day}`}
      data-board-day={day}
      style={{ scrollMarginInlineStart: TRIAGE_CLEARANCE_PX }}
      className={`flex max-h-[calc(100vh-14rem)] w-[284px] shrink-0 flex-col rounded-2xl border transition-all ${
        highlighted
          ? 'border-primary-500 bg-primary-50/40 ring-2 ring-primary-500/40 dark:border-gold dark:bg-gold/10 dark:ring-gold/40'
          : `bg-cream/70 dark:bg-navy-900/70 ${
              isToday ? 'border-primary-300 dark:border-gold/40' : 'border-gray-200 dark:border-dusk-700'
            }`
      }`}
    >
      <header className="space-y-1.5 border-b border-gray-200/80 px-3.5 py-2.5 dark:border-dusk-700">
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate m-0">
            <button
              type="button"
              onClick={onOpenDay}
              title={`Open ${label} in Day view`}
              className="focus-ring max-w-full truncate rounded text-left font-display text-sm font-bold text-charcoal hover:text-primary-600 dark:text-white dark:hover:text-gold"
            >
              {label} · {formatDateOnly(day, { weekday: 'short', month: 'short', day: 'numeric' })}
            </button>
          </h3>
          <span className="flex shrink-0 items-center gap-1.5">
            {weather && (
              <span
                className="inline-flex items-center gap-1 text-xs tabular-nums text-slate dark:text-dusk-300"
                title={weather.conditions ?? undefined}
              >
                <Icon name={weather.icon} size={14} className="shrink-0" />
                {weather.high !== null && <span>{formatTemperature(weather.high)}</span>}
              </span>
            )}
            {isToday && (
              <span className="rounded-full bg-primary-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                Today
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate dark:text-dusk-400">
          <span className="truncate">{summary?.primaryCity ?? 'No city yet'}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            {overlapCount > 0 && (
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                {overlapCount} overlapping
              </span>
            )}
            {pacingMeta && (
              <span
                className={`inline-flex items-center gap-1 font-medium ${pacingMeta.textColor}`}
                title={`${pacingMeta.label} (${stopCount} ${stopCount === 1 ? 'stop' : 'stops'}${pacing.scheduledMinutes > 0 ? `, ${formatMinutes(pacing.scheduledMinutes)}` : ''})`}
              >
                <span className="flex items-center gap-0.5" aria-hidden="true">
                  {[1, 2, 3].map((dot) => (
                    <span
                      key={dot}
                      className={`h-1.5 w-2 rounded-full ${
                        dot <= pacingMeta.count ? pacingMeta.barColor : 'bg-gray-200 dark:bg-dusk-700'
                      }`}
                    />
                  ))}
                </span>
                <span>{pacingMeta.label}</span>
              </span>
            )}
          </span>
        </div>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {blocks.length === 0 ? (
          dataPending && unfilteredBlocks.length === 0 ? null : (
            <p className="rounded-xl border border-dashed border-gray-300/80 px-3 py-6 text-center text-xs text-slate dark:border-dusk-700 dark:text-dusk-400">
              {unfilteredBlocks.length > 0 ? 'Nothing matches this filter.' : 'Nothing planned yet.'}
            </p>
          )
        ) : (
          blocks.map((block) => (
            <BoardCard
              key={block.key}
              block={block}
              dayKey={day}
              isSelected={selectedBlock?.day === day && selectedBlock?.key === block.key}
              hasOverlap={Boolean(overlaps?.has(block.key))}
              displayCurrency={displayCurrency}
              tripTimezone={tripTimezone}
              homeTimezone={homeTimezone}
              dragEnabled={dragEnabled}
              onClick={() => onInspectBlock(block)}
            />
          ))
        )}
      </div>

      {canEdit && (
        <footer className="border-t border-gray-200/80 p-2 dark:border-dusk-700">
          <button
            type="button"
            onClick={onAddToDay}
            className="btn-ghost-sm w-full justify-center text-xs"
          >
            <Icon name="add" size={15} />
            {addLabel}
          </button>
        </footer>
      )}
    </section>
  );
}

/**
 * Multi-day side-by-side Board view for spatial itinerary rebalancing on desktop.
 * Pins the "No day yet" Triage column on the left and lays out every trip day as a
 * droppable column with city, weather, pacing bar, and draggable cards.
 */
export default function ChronicleBoardView({
  days,
  blocksByDay,
  allBlocksByDay,
  overlapsByDay,
  unscheduled,
  totalUnscheduledCount,
  summaries,
  weatherByDay,
  todayKey,
  selectedBlock,
  displayCurrency,
  canEdit,
  dragEnabled,
  getDayLabel,
  getDayAddLabel,
  tripTimezone,
  homeTimezone,
  dataPending = false,
  activeDrag = null,
  onInspectBlock,
  onOpenDay,
  onAddToDay,
  onAddNoDay,
}: ChronicleBoardViewProps) {
  const totalUnscheduled = totalUnscheduledCount ?? unscheduled.length;

  if (days.length === 0) {
    if (dataPending) return null;
    return (
      <div className="panel py-10 text-center text-sm text-slate dark:text-dusk-400">
        Add trip dates or schedule an item on a day to use the multi-day Board view.
      </div>
    );
  }

  return (
    <div
      data-testid="chronicle-board-view"
      {...{ [BOARD_SCROLLER_ATTRIBUTE]: '' }}
      className="flex items-stretch gap-3.5 overflow-x-auto pb-4"
    >
      {(canEdit || totalUnscheduled > 0) && (
        <TriageBoardColumn
          unscheduled={unscheduled}
          totalUnscheduledCount={totalUnscheduled}
          selectedBlock={selectedBlock}
          displayCurrency={displayCurrency}
          tripTimezone={tripTimezone}
          homeTimezone={homeTimezone}
          canEdit={canEdit}
          dragEnabled={dragEnabled}
          dataPending={dataPending}
          activeDrag={activeDrag}
          onInspect={(block) => onInspectBlock(null, block)}
          onAddNoDay={onAddNoDay}
        />
      )}

      {days.map((day) => {
        const visible = blocksByDay.get(day) ?? [];
        const unfiltered = allBlocksByDay?.get(day) ?? visible;
        return (
          <DayBoardColumn
            key={day}
            day={day}
            label={getDayLabel(day)}
            blocks={visible}
            unfilteredBlocks={unfiltered}
            overlaps={overlapsByDay.get(day)}
            summary={summaries.get(day)}
            weather={weatherByDay[day]}
            isToday={day === todayKey}
            selectedBlock={selectedBlock}
            displayCurrency={displayCurrency}
            tripTimezone={tripTimezone}
            homeTimezone={homeTimezone}
            canEdit={canEdit}
            dragEnabled={dragEnabled}
            dataPending={dataPending}
            activeDrag={activeDrag}
            addLabel={getDayAddLabel(day)}
            onInspectBlock={(block) => onInspectBlock(day, block)}
            onOpenDay={() => onOpenDay(day)}
            onAddToDay={() => onAddToDay(day)}
          />
        );
      })}
    </div>
  );
}
