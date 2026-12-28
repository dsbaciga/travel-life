import Icon from '../ui/Icon';
import type { AgendaItem } from '../../utils/dayAgenda';
import { formatTimeInTimezone } from '../../utils/timezone';

interface AgendaListProps {
  items: AgendaItem[];
  activeKey?: string | null;
  /** Hover or focus on a row; null when it leaves. Drives the map highlight. */
  onActiveChange?: (key: string | null) => void;
  /** Activating a row, e.g. to open the item in the trip page. */
  onOpen?: (item: AgendaItem) => void;
  /** Shown when the day has no items. */
  emptyMessage?: string;
  /** Heading over the untimed items, which have no number and no pin. */
  alsoLabel?: string;
}

/** A leg with coordinates only for its destination is pinned there, so it counts too. */
const hasPlace = (item: AgendaItem) => item.point !== null || item.endPoint !== null;

/** The chip under a row's title when it has no subtitle. */
const TYPE_LABEL: Record<AgendaItem['type'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  custom: 'Custom item',
  food: 'Meal',
  journal: 'Journal',
  expense: 'Expense',
};

/** Untimed types that read as "All day" in the time column; the rest leave it empty. */
const ALL_DAY_TYPES = new Set<AgendaItem['type']>(['activity', 'custom', 'lodging']);

function RowTitle({ item }: { item: AgendaItem }) {
  if (item.type === 'transportation' && item.fromName && item.toName) {
    return (
      <>
        {item.fromName}
        <Icon name="chevronRight" size={16} className="inline-block align-text-bottom mx-0.5" />
        <span className="sr-only"> to </span>
        {item.toName}
      </>
    );
  }
  return <>{item.title}</>;
}

/**
 * A day's agenda: the timed stops as a numbered list (the number on each row is the number on its
 * map pin), then the day's untimed items under a heading, without numbers or pins. A numbered row
 * with no place attached is marked so the missing pin is explained rather than looking like a bug.
 */
export default function AgendaList({
  items,
  activeKey,
  onActiveChange,
  onOpen,
  emptyMessage = 'Nothing scheduled for this day.',
  alsoLabel = 'Also on this day',
}: AgendaListProps) {
  if (items.length === 0) {
    return <p className="py-6 text-sm text-slate dark:text-dusk-400">{emptyMessage}</p>;
  }

  const stops = items.filter((item) => item.number > 0);
  const also = items.filter((item) => item.number <= 0);

  const renderRow = (item: AgendaItem) => {
    const active = item.key === activeKey;
    const numbered = item.number > 0;
    const time = item.time
      ? formatTimeInTimezone(item.time, item.timezone, undefined, false)
      : ALL_DAY_TYPES.has(item.type)
        ? 'All day'
        : '';

    return (
      <li key={item.key}>
        <button
          type="button"
          onClick={() => onOpen?.(item)}
          onMouseEnter={() => onActiveChange?.(item.key)}
          onMouseLeave={() => onActiveChange?.(null)}
          onFocus={() => onActiveChange?.(item.key)}
          onBlur={() => onActiveChange?.(null)}
          className={`w-full min-h-[56px] flex items-center gap-3 px-2 py-2.5 text-left rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 ${
            active ? 'bg-primary-50 dark:bg-navy-700' : 'hover:bg-primary-50/60 dark:hover:bg-navy-700/60'
          }`}
        >
          {numbered ? (
            <span
              className={`flex-none w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                hasPlace(item)
                  ? 'bg-gold text-navy-900'
                  : 'border border-dashed border-slate/50 dark:border-dusk-500 text-slate dark:text-dusk-400'
              }`}
              aria-hidden="true"
            >
              {item.number}
            </span>
          ) : (
            <span className="flex-none w-7 h-7" aria-hidden="true" />
          )}
          <span className="flex-none w-14 sm:w-[4.5rem] text-xs sm:text-sm tabular-nums text-slate dark:text-dusk-300">
            {time}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-charcoal dark:text-white line-clamp-3 sm:line-clamp-1 break-words">
              <RowTitle item={item} />
            </span>
            <span className="block text-sm text-slate dark:text-dusk-400 line-clamp-2 sm:line-clamp-1 break-words">
              {item.subtitle ?? TYPE_LABEL[item.type]}
              {numbered && !hasPlace(item) && ' · no place set'}
            </span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <div>
      {stops.length > 0 && (
        <ol className="divide-y divide-primary-500/10 dark:divide-navy-700">{stops.map(renderRow)}</ol>
      )}
      {also.length > 0 && (
        <>
          {stops.length > 0 && (
            <h3 className="eyebrow mt-4 mb-1 px-2">{alsoLabel}</h3>
          )}
          <ul className="divide-y divide-primary-500/10 dark:divide-navy-700">{also.map(renderRow)}</ul>
        </>
      )}
    </div>
  );
}
