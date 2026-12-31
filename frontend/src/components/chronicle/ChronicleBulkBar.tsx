import { formatDateOnly } from '../../utils/timezone';
import Icon from '../ui/Icon';

const BULK_STICKY_TOP =
  'top-[calc(7.5rem+var(--trip-floating-header-h,0px))] sm:top-[calc(8.5rem+var(--trip-floating-header-h,0px))] lg:top-[calc(5rem+var(--trip-floating-header-h,0px))]';

interface ChronicleBulkBarProps {
  selectedCount: number;
  days: string[];
  bulkMoveDay: string;
  onBulkMoveDayChange: (day: string) => void;
  getDayLabel: (day: string) => string;
  isBulkBusy: boolean;
  onBulkMove: () => void;
  onBulkDelete: () => void;
}

export function ChronicleBulkBar({
  selectedCount,
  days,
  bulkMoveDay,
  onBulkMoveDayChange,
  getDayLabel,
  isBulkBusy,
  onBulkMove,
  onBulkDelete,
}: ChronicleBulkBarProps) {
  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className={`panel-tight sticky z-20 flex flex-wrap items-center justify-between gap-3 text-sm shadow-sm ${BULK_STICKY_TOP}`}
    >
      <span role="status" className="font-semibold text-charcoal dark:text-white">
        {selectedCount > 0 ? `${selectedCount} selected` : 'Tick the items to move or delete.'}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {days.length > 1 && (
          <>
            <select
              aria-label="Move selected items to day"
              value={bulkMoveDay}
              onChange={(e) => onBulkMoveDayChange(e.target.value)}
              className="input w-auto py-1 text-sm"
            >
              {days.map((d) => (
                <option key={d} value={d}>
                  {getDayLabel(d)} · {formatDateOnly(d)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onBulkMove}
              disabled={isBulkBusy || selectedCount === 0}
              className="btn btn-secondary btn-sm"
            >
              Move
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onBulkDelete}
          disabled={isBulkBusy || selectedCount === 0}
          className="btn-link-danger-sm"
        >
          <Icon name="delete" size={16} />
          Delete
        </button>
      </div>
    </div>
  );
}
