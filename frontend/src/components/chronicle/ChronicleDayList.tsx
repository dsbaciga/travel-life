import { formatDateOnly } from '../../utils/timezone';

export interface ChronicleDayListProps {
  days: string[];
  selectedDay: string;
  todayKey: string | null;
  /** "Day 3", "Before the trip". */
  getDayLabel: (day: string) => string;
  onSelect: (day: string) => void;
  /** Cap the height and show a fade at the bottom to say the list scrolls. */
  scrollable?: boolean;
}

/**
 * The trip's days as a list: the outline beside the stream on desktop, and the day picker on a phone.
 * The day on screen is marked with `aria-current`.
 */
export default function ChronicleDayList({
  days,
  selectedDay,
  todayKey,
  getDayLabel,
  onSelect,
  scrollable = false,
}: ChronicleDayListProps) {
  const hasMore = scrollable && days.length > 7;
  return (
    <div className="relative">
      <ul
        role="list"
        aria-label="Days"
        className={`space-y-1 ${scrollable ? 'max-h-[min(26rem,55vh)] overflow-y-auto pr-1' : ''}`}
      >
        {days.map((day) => {
          const active = day === selectedDay;
          return (
            <li key={day}>
            <button
              type="button"
              onClick={() => onSelect(day)}
              aria-current={active ? 'true' : undefined}
              className={`focus-ring flex min-h-[36px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                active
                  ? 'border border-primary-200 bg-primary-50 font-semibold text-primary-700 dark:border-gold/30 dark:bg-gold/15 dark:text-gold'
                  : 'border border-transparent text-slate hover:bg-cream dark:text-dusk-300 dark:hover:bg-navy-900'
              }`}
            >
              <span className="truncate">
                {getDayLabel(day)} · {formatDateOnly(day)}
              </span>
              {day === todayKey && (
                <span className="shrink-0 rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                  Today
                </span>
              )}
            </button>
            </li>
          );
        })}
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
