import Icon from '../ui/Icon';

export interface HeroTripSwitcherProps {
  /** 1-indexed position of the currently shown trip. */
  current: number;
  /** Total trips available to cycle through. */
  total: number;
  onPrevious: () => void;
  onNext: () => void;
}

/**
 * Compact prev/next switcher shown in the Home hero card when the user has
 * multiple In Progress, Planned, or Planning trips.
 */
export default function HeroTripSwitcher({
  current,
  total,
  onPrevious,
  onNext,
}: HeroTripSwitcherProps) {
  if (total <= 1) return null;

  return (
    <div
      role="group"
      aria-label="Switch active trip"
      className="inline-flex items-center gap-1 rounded-lg border border-primary-500/15 dark:border-navy-700 bg-cream/80 dark:bg-navy-900/60 p-0.5"
    >
      <button
        type="button"
        onClick={onPrevious}
        aria-label="Previous trip"
        className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate dark:text-dusk-300 hover:bg-primary-50 dark:hover:bg-navy-700 hover:text-primary-700 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 transition-colors"
      >
        <Icon name="chevronLeft" size={18} />
      </button>
      <span className="px-1.5 text-xs font-medium text-slate dark:text-dusk-300 tabular-nums select-none">
        {current} of {total}
      </span>
      <button
        type="button"
        onClick={onNext}
        aria-label="Next trip"
        className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate dark:text-dusk-300 hover:bg-primary-50 dark:hover:bg-navy-700 hover:text-primary-700 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 transition-colors"
      >
        <Icon name="chevronRight" size={18} />
      </button>
    </div>
  );
}
