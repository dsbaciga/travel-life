import { useDroppable } from '@dnd-kit/core';
import { formatDateOnly } from '../../utils/timezone';
import type { DayRailSummary } from '../../utils/chronicleDaySummary';
import type { DayPacingLevel } from '../../utils/chroniclePacing';
import Icon from '../ui/Icon';

export interface ChronicleDayListProps {
  days: string[];
  selectedDay: string;
  todayKey: string | null;
  /** "Day 3", "Before the trip". */
  getDayLabel: (day: string) => string;
  onSelect: (day: string) => void;
  /** Cap the height and show a fade at the bottom to say the list scrolls. */
  scrollable?: boolean;
  /** Per-day telemetry (city, weather icon, pacing level, overlap warning). */
  summaries?: ReadonlyMap<string, DayRailSummary>;
  /** Enable `@dnd-kit/core` drop targets (`day:${day}`) on each day row. */
  dropTargetEnabled?: boolean;
}

const PACING_BARS: Record<Exclude<DayPacingLevel, 'empty'>, { count: number; color: string; label: string }> = {
  light: { count: 1, color: 'bg-emerald-500 dark:bg-emerald-400', label: 'Relaxed' },
  balanced: { count: 2, color: 'bg-primary-500 dark:bg-gold', label: 'Balanced' },
  packed: { count: 3, color: 'bg-amber-500 dark:bg-amber-400', label: 'Packed' },
};

function DayListRow({
  day,
  active,
  isToday,
  label,
  summary,
  dropTargetEnabled,
  onSelect,
}: {
  day: string;
  active: boolean;
  isToday: boolean;
  label: string;
  summary?: DayRailSummary;
  dropTargetEnabled: boolean;
  onSelect: (day: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `day:${day}`,
    data: { targetDay: day },
    disabled: !dropTargetEnabled,
  });

  const pacing = summary && summary.pacingLevel !== 'empty' ? PACING_BARS[summary.pacingLevel] : null;
  const hasSecondLine = Boolean(summary?.primaryCity || pacing);

  return (
    <li ref={dropTargetEnabled ? setNodeRef : undefined}>
      <button
        type="button"
        onClick={() => onSelect(day)}
        aria-current={active ? 'true' : undefined}
        className={`focus-ring flex min-h-[38px] w-full flex-col justify-center gap-0.5 rounded-xl px-3 py-2 text-left text-sm transition-all ${
          isOver
            ? 'border border-primary-500 bg-primary-100/80 ring-2 ring-primary-500/50 dark:border-gold dark:bg-gold/25 dark:ring-gold/50'
            : active
              ? 'border border-primary-200 bg-primary-50 font-semibold text-primary-700 dark:border-gold/30 dark:bg-gold/15 dark:text-gold'
              : 'border border-transparent text-slate hover:bg-cream dark:text-dusk-300 dark:hover:bg-navy-900'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="truncate">
            {label} · {formatDateOnly(day)}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {summary?.weatherIcon && (
              <Icon
                name={summary.weatherIcon}
                size={14}
                className="shrink-0 opacity-80"
              />
            )}
            {summary?.hasWarning && (
              <span
                title="Overlapping items on this day"
                aria-label="Has scheduling overlap"
                className="h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400"
              />
            )}
            {isToday && (
              <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                Today
              </span>
            )}
          </span>
        </div>

        {hasSecondLine && (
          <div className="flex w-full items-center justify-between gap-2 text-[11px] font-normal text-slate/80 dark:text-dusk-400">
            <span className="truncate">{summary?.primaryCity ?? ''}</span>
            {pacing && (
              <span
                className="flex shrink-0 items-center gap-0.5"
                title={`${pacing.label} (${summary?.itemCount ?? 0} ${summary?.itemCount === 1 ? 'stop' : 'stops'})`}
                aria-hidden="true"
              >
                {[1, 2, 3].map((dot) => (
                  <span
                    key={dot}
                    className={`h-1 w-2 rounded-full ${
                      dot <= pacing.count ? pacing.color : 'bg-gray-200 dark:bg-dusk-700'
                    }`}
                  />
                ))}
              </span>
            )}
          </div>
        )}
      </button>
    </li>
  );
}

/**
 * The trip's days as a list: the outline beside the stream on desktop, and the day picker on a phone.
 * Displays optional per-day telemetry (city, weather, pacing, overlaps) and accepts drag-to-day drops.
 */
export default function ChronicleDayList({
  days,
  selectedDay,
  todayKey,
  getDayLabel,
  onSelect,
  scrollable = false,
  summaries,
  dropTargetEnabled = false,
}: ChronicleDayListProps) {
  const hasMore = scrollable && days.length > 7;
  return (
    <div className="relative">
      <ul
        role="list"
        aria-label="Days"
        className={`space-y-1 ${scrollable ? 'max-h-[min(26rem,55vh)] overflow-y-auto pr-1' : ''}`}
      >
        {days.map((day) => (
          <DayListRow
            key={day}
            day={day}
            active={day === selectedDay}
            isToday={day === todayKey}
            label={getDayLabel(day)}
            summary={summaries?.get(day)}
            dropTargetEnabled={dropTargetEnabled}
            onSelect={onSelect}
          />
        ))}
      </ul>
      {hasMore && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-transparent dark:from-navy-800"
        />
      )}
    </div>
  );
}
