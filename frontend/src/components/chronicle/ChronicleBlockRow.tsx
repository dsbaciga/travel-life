import { Fragment, type ReactNode } from 'react';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { formatTimeInTimezone } from '../../utils/timezone';
import formatCurrency from '../../utils/formatCurrency';
import MarkdownRenderer from '../MarkdownRenderer';
import ChroniclePlaceChip from './ChroniclePlaceChip';
import ChronicleOverlapChip from './ChronicleOverlapChip';
import FlightStatusBadge from '../FlightStatusBadge';

const CHRONICLE_TYPE_LABELS: Record<ChronicleBlock['entityType'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Food',
  journal: 'Journal',
  expense: 'Expense',
  custom: 'Custom',
};

export interface ChronicleBlockRowProps {
  block: ChronicleBlock;
  /** The day the row sits on. Part of its `data-block-id`, so a stay's repeating blocks stay unique. */
  dayKey: string;
  /** Selected in the Inspector, or ticked in Select mode. */
  isSelected: boolean;
  /** Show the block's map-pin number. The whole-trip view leaves it out. */
  showNumber?: boolean;
  /** Show the block's notes (Markdown, clamped to three lines). */
  showNotes?: boolean;
  displayCurrency: string;
  /** Other items this one overlaps with, for the overlap chip. */
  overlapsWith?: string[];
  /** Select mode: a checkbox in front of the row. */
  selectMode?: boolean;
  onToggleSelect?: (key: string) => void;
  onClick: () => void;
  /** Narrow screens have no side Inspector: when set, it shows under the row. */
  inlineInspector?: ReactNode;
  onCloseInline?: () => void;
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
  overlapsWith,
  selectMode = false,
  onToggleSelect,
  onClick,
  inlineInspector,
  onCloseInline,
}: ChronicleBlockRowProps) {
  return (
    <Fragment>
      <div
        data-block-id={`${dayKey}|${block.key}`}
        className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${
          isSelected
            ? 'border-primary-500 dark:border-gold bg-white dark:bg-navy-800 shadow-md'
            : 'border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 hover:border-primary-300 dark:hover:border-dusk-500'
        }`}
      >
        {selectMode && (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect?.(block.key)}
            className="mt-1 h-4 w-4 shrink-0 rounded accent-primary-600 dark:accent-gold"
            aria-label={`Select ${block.title}`}
          />
        )}
        <button
          type="button"
          onClick={onClick}
          aria-pressed={isSelected}
          className="flex-1 min-w-0 text-left flex items-start gap-3"
        >
          <div className="flex flex-col items-center shrink-0 w-12">
            <span className="text-xs font-mono font-semibold text-slate dark:text-dusk-300">
              {block.time ? formatTimeInTimezone(block.time, block.timezone) : 'All day'}
            </span>
            {showNumber && (
              <span
                className={`mt-1.5 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                  isSelected
                    ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900'
                    : 'bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300'
                }`}
              >
                {block.number}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300 shrink-0">
                  {CHRONICLE_TYPE_LABELS[block.entityType]}
                </span>
                <span className="text-sm font-bold text-charcoal dark:text-white truncate">{block.title}</span>
              </div>
              {block.cost != null && block.cost > 0 && (
                <span className="text-xs font-mono font-semibold text-slate dark:text-dusk-300 shrink-0">
                  {formatCurrency(block.cost, block.currency || displayCurrency)}
                </span>
              )}
            </div>

            {block.subtitle && (
              <p className="text-xs text-slate dark:text-dusk-400 truncate">{block.subtitle}</p>
            )}

            {showNotes && block.notes && (
              <div className="text-xs text-charcoal dark:text-warm-gray pt-1 line-clamp-3 leading-relaxed overflow-hidden">
                <MarkdownRenderer content={block.notes} compact />
              </div>
            )}

            <div className="pt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate dark:text-dusk-400">
              {block.rating != null && (
                <span className="text-primary-600 dark:text-gold font-semibold">{'★'.repeat(block.rating)}</span>
              )}
              {block.confirmationNumber && <span className="font-mono">Ref: {block.confirmationNumber}</span>}
              {block.point && <span>Mapped</span>}
              <ChronicleOverlapChip with={overlapsWith} />
              <ChroniclePlaceChip place={block.place} endPlace={block.endPlace} />
              <FlightStatusBadge flightTracking={block.flightTracking} compact />
            </div>
          </div>
        </button>
      </div>
      {inlineInspector && (
        <div className="lg:hidden rounded-2xl border border-primary-500/40 dark:border-gold/40 bg-cream dark:bg-navy-900 p-2 space-y-2">
          {onCloseInline && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onCloseInline}
                className="min-h-[36px] px-3 text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
              >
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
