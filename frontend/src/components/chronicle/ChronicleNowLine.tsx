import { useShowBudget } from '../../hooks/useShowBudget';
import { useNow } from '../../hooks/useNow';
import { formatTimeInTimezone } from '../../utils/timezone';
import Icon from '../ui/Icon';
import type { ComposerItemType } from './TripItemComposerModal';

interface ChronicleNowLineProps {
  tripTimezone: string;
  /** Quick-add buttons. Left out for a view-only member, who cannot add anything. */
  onCompose?: (type: ComposerItemType) => void;
}

/**
 * Live "You are here" hairline placed between completed and upcoming blocks on Today
 * during Go phase. Isolates its 30s clock tick so the rest of the day stream stays still.
 */
export default function ChronicleNowLine({ tripTimezone, onCompose }: ChronicleNowLineProps) {
  const showCosts = useShowBudget();
  const now = useNow(30_000);
  const clock = formatTimeInTimezone(now.toISOString(), tripTimezone, null, false);

  return (
    <div
      data-testid="chronicle-now-line"
      role="status"
      aria-label={`Current time: ${clock}`}
      className="my-2 flex flex-wrap items-center gap-2 py-1"
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary-600 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white shadow-sm dark:bg-gold dark:text-navy-950">
        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse motion-reduce:animate-none dark:bg-navy-950" aria-hidden="true" />
        Now · {clock}
      </span>
      <span className="h-px min-w-[2rem] flex-1 bg-primary-500/60 dark:bg-gold/60" aria-hidden="true" />
      {onCompose && (
      <div className="flex items-center gap-1">
        {showCosts && (
          <button
            type="button"
            onClick={() => onCompose('expense')}
            className="btn-ghost-sm !min-h-[28px] !px-2 !py-0.5 text-xs"
          >
            <Icon name="add" size={14} />
            Expense
          </button>
        )}
        <button
          type="button"
          onClick={() => onCompose('food')}
          className="btn-ghost-sm !min-h-[28px] !px-2 !py-0.5 text-xs"
        >
          <Icon name="add" size={14} />
          Meal
        </button>
        <button
          type="button"
          onClick={() => onCompose('journal')}
          className="btn-ghost-sm !min-h-[28px] !px-2 !py-0.5 text-xs"
        >
          <Icon name="add" size={14} />
          Note
        </button>
      </div>
      )}
    </div>
  );
}
