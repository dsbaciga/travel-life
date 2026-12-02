import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { formatDateOnly, formatTimeInTimezone } from '../../utils/timezone';
import formatCurrency from '../../utils/formatCurrency';
import ChroniclePlaceChip from './ChroniclePlaceChip';
import ChronicleOverlapChip from './ChronicleOverlapChip';
import ChronicleWeatherChip from './ChronicleWeatherChip';
import FlightStatusBadge from '../FlightStatusBadge';
import type { WeatherDisplay } from '../../types/weather';

const TYPE_LABELS: Record<ChronicleBlock['entityType'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Food',
  journal: 'Journal',
  expense: 'Expense',
  custom: 'Custom',
};

export interface ChronicleTripStreamProps {
  /** Every day of the trip, in order. */
  days: string[];
  /** Each day's blocks, already narrowed by the lens. A day with no entry shows as empty. */
  blocksByDay: Map<string, ChronicleBlock[]>;
  /** Overlap warnings per day: block key to the titles it clashes with. */
  overlapsByDay: Map<string, Map<string, string[]>>;
  todayKey: string | null;
  /** Each day's weather by `YYYY-MM-DD`. A day with no entry shows no weather chip. */
  weatherByDay?: Record<string, WeatherDisplay>;
  selectedDay: string;
  selectedKey: string | null;
  displayCurrency: string;
  /** Narrow screens have no side Inspector: this block's Inspector shows under its row. */
  inlineInspectKey: string | null;
  renderInspector: (block: ChronicleBlock) => ReactNode;
  onSelectBlock: (day: string, key: string) => void;
}

interface DaySectionProps {
  day: string;
  index: number;
  blocks: ChronicleBlock[];
  overlaps: Map<string, string[]> | undefined;
  collapsed: boolean;
  isToday: boolean;
  weather?: WeatherDisplay;
  isSelectedDay: boolean;
  selectedKey: string | null;
  displayCurrency: string;
  inlineInspectKey: string | null;
  renderInspector: (block: ChronicleBlock) => ReactNode;
  onToggle: (day: string) => void;
  onSelectBlock: (day: string, key: string) => void;
}

function DaySection({
  day,
  index,
  blocks,
  overlaps,
  collapsed,
  isToday,
  weather,
  isSelectedDay,
  selectedKey,
  displayCurrency,
  inlineInspectKey,
  renderInspector,
  onToggle,
  onSelectBlock,
}: DaySectionProps) {
  const overlapCount = overlaps?.size ?? 0;

  return (
    <section
      aria-label={`Day ${index + 1}`}
      data-testid={`trip-day-${day}`}
      data-day={day}
      className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800"
    >
      <h3 className="sticky top-[calc(4rem+var(--trip-floating-header-h,0px))] sm:top-[calc(5rem+var(--trip-floating-header-h,0px))] z-10 m-0 rounded-t-2xl border-b border-gray-100 dark:border-dusk-700 bg-white/95 dark:bg-navy-800/95 backdrop-blur">
        <button
          type="button"
          onClick={() => onToggle(day)}
          aria-expanded={!collapsed}
          className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left"
        >
          <span className="min-w-0 flex items-center gap-2">
            <span aria-hidden="true" className="text-xs text-slate dark:text-dusk-400">
              {collapsed ? '▸' : '▾'}
            </span>
            <span
              className={`text-sm font-bold truncate ${
                isSelectedDay ? 'text-primary-700 dark:text-gold' : 'text-charcoal dark:text-white'
              }`}
            >
              Day {index + 1} · {formatDateOnly(day)}
            </span>
            {isToday && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary-600 dark:bg-gold text-white dark:text-navy-900">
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
        <div className="p-2.5 space-y-2">
          {blocks.length === 0 ? (
            <p className="px-1.5 py-2 text-xs text-slate dark:text-dusk-400">Nothing on this day.</p>
          ) : (
            blocks.map((block) => {
              const isSelected = isSelectedDay && selectedKey === block.key;
              return (
                <Fragment key={block.key}>
                  <button
                    type="button"
                    onClick={() => onSelectBlock(day, block.key)}
                    aria-pressed={isSelected}
                    className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-primary-500 dark:border-gold bg-white dark:bg-navy-800 shadow-sm'
                        : 'border-gray-200 dark:border-dusk-700 bg-cream/50 dark:bg-navy-900/50 hover:border-primary-300 dark:hover:border-dusk-500'
                    }`}
                  >
                    <span className="shrink-0 w-12 text-xs font-mono font-semibold text-slate dark:text-dusk-300">
                      {block.time ? formatTimeInTimezone(block.time, block.timezone) : 'All day'}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300 shrink-0">
                            {TYPE_LABELS[block.entityType]}
                          </span>
                          <span className="text-sm font-bold text-charcoal dark:text-white truncate">
                            {block.title}
                          </span>
                        </span>
                        {block.cost != null && block.cost > 0 && (
                          <span className="text-xs font-mono font-semibold text-slate dark:text-dusk-300 shrink-0">
                            {formatCurrency(block.cost, block.currency || displayCurrency)}
                          </span>
                        )}
                      </span>
                      {block.subtitle && (
                        <span className="block text-xs text-slate dark:text-dusk-400 truncate">
                          {block.subtitle}
                        </span>
                      )}
                      <span className="flex flex-wrap items-center gap-2 text-xs text-slate dark:text-dusk-400">
                        <ChronicleOverlapChip with={overlaps?.get(block.key)} />
                        <ChroniclePlaceChip place={block.place} endPlace={block.endPlace} />
                        <FlightStatusBadge flightTracking={block.flightTracking} compact />
                      </span>
                    </span>
                  </button>
                  {isSelectedDay && inlineInspectKey === block.key && (
                    <div className="lg:hidden rounded-2xl border border-primary-500/40 dark:border-gold/40 bg-cream dark:bg-navy-900 p-2">
                      {renderInspector(block)}
                    </div>
                  )}
                </Fragment>
              );
            })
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
  overlapsByDay,
  todayKey,
  weatherByDay,
  selectedDay,
  selectedKey,
  displayCurrency,
  inlineInspectKey,
  renderInspector,
  onSelectBlock,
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
          {days.length} {days.length === 1 ? 'day' : 'days'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCollapsed(new Set())}
            disabled={collapsed.size === 0}
            className="font-semibold text-primary-600 dark:text-teal-300 hover:underline disabled:opacity-40 disabled:no-underline min-h-[32px]"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(new Set(days))}
            disabled={allCollapsed}
            className="font-semibold text-primary-600 dark:text-teal-300 hover:underline disabled:opacity-40 disabled:no-underline min-h-[32px]"
          >
            Collapse all
          </button>
        </div>
      </div>

      {days.map((day, index) => (
        <DaySection
          key={day}
          day={day}
          index={index}
          blocks={blocksByDay.get(day) ?? []}
          overlaps={overlapsByDay.get(day)}
          collapsed={collapsed.has(day)}
          isToday={day === todayKey}
          weather={weatherByDay?.[day]}
          isSelectedDay={day === selectedDay}
          selectedKey={day === selectedDay ? selectedKey : null}
          displayCurrency={displayCurrency}
          inlineInspectKey={day === selectedDay ? inlineInspectKey : null}
          renderInspector={renderInspector}
          onToggle={toggle}
          onSelectBlock={onSelectBlock}
        />
      ))}
    </div>
  );
}
