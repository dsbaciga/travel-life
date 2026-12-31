import { useId, useState } from 'react';
import Icon from './ui/Icon';
import CurrencySelect from './CurrencySelect';
import TimezoneSelect from './TimezoneSelect';
import { useShowBudget } from '../hooks/useShowBudget';
import type { PendingEntity } from '../types/pdfImport';
import {
  ENTITY_TYPE_LABELS,
  describeBookingWhen,
  describeEntity,
  hasDateTimePicker,
  isRental,
  joinDateTime,
  reviewFieldLabel,
  reviewFields,
  splitDateTime,
} from '../utils/pdfImportReview';

export type ReviewItemState =
  | { kind: 'pending' }
  | { kind: 'accepted' }
  | { kind: 'rejected' }
  | { kind: 'failed'; message: string };

const INPUT_CLASSES =
  'w-full rounded border border-stone-300 dark:border-dusk-600 bg-white dark:bg-dusk-800 text-stone-800 dark:text-dusk-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-amber-500';

const LABEL_CLASSES = 'block text-xs font-medium text-stone-600 dark:text-dusk-400 mb-1';

/** A date and a time, side by side. Without a time the item is on that day with no set hour. */
function DateTimeFields({ id, value, onChange }: { id: string; value: unknown; onChange: (value: string) => void }) {
  const { date, time } = splitDateTime(value);
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor={`${id}-date`} className={LABEL_CLASSES}>Date</label>
        <input
          id={`${id}-date`}
          type="date"
          value={date}
          onChange={(e) => onChange(joinDateTime(e.target.value, time))}
          className={INPUT_CLASSES}
        />
      </div>
      <div>
        <label htmlFor={`${id}-time`} className={LABEL_CLASSES}>Time</label>
        <input
          id={`${id}-time`}
          type="time"
          value={time}
          disabled={!date}
          onChange={(e) => onChange(joinDateTime(date, e.target.value))}
          className={`${INPUT_CLASSES} disabled:opacity-50`}
        />
      </div>
    </div>
  );
}

interface Props {
  entity: PendingEntity;
  data: Record<string, unknown>;
  state: ReviewItemState;
  /** Whether the item starts with its details open. */
  defaultOpen: boolean;
  busy: boolean;
  canAccept: boolean;
  onChange: (field: string, value: string) => void;
  onAccept: () => void;
  onReject: () => void;
}

function confidenceClasses(confidence: number): string {
  if (confidence >= 0.85) return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
  if (confidence >= 0.6) return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400';
  return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
}

/** One parsed booking: a summary line, editable details, and accept / reject. */
export default function PdfReviewItem({
  entity,
  data,
  state,
  defaultOpen,
  busy,
  canAccept,
  onChange,
  onAccept,
  onReject,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const label = ENTITY_TYPE_LABELS[entity.entityType];
  const title = describeEntity(data) ?? label;
  const when = describeBookingWhen(entity.entityType, data);
  const fields = reviewFields(entity.entityType, data, useShowBudget());
  const settled = state.kind === 'accepted' || state.kind === 'rejected';

  return (
    <li
      className={`rounded-lg border p-3 ${
        state.kind === 'failed'
          ? 'border-red-300 dark:border-red-700'
          : 'border-stone-200 dark:border-dusk-700'
      } ${settled ? 'opacity-70' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-stone-500 dark:text-dusk-400 eyebrow">{label}</p>
          <p className="font-medium text-charcoal dark:text-warm-gray break-words">{title}</p>
          {when && (
            <p className="text-sm text-stone-600 dark:text-dusk-300 break-words" data-testid="review-item-when">
              {when}
            </p>
          )}
          <span className={`mt-1 inline-flex px-2 py-0.5 rounded text-xs font-medium ${confidenceClasses(entity.confidence)}`}>
            {Math.round(entity.confidence * 100)}% sure
          </span>
        </div>
        {settled ? (
          <span className="flex-none inline-flex items-center gap-1 text-sm text-stone-600 dark:text-dusk-300">
            <Icon name={state.kind === 'accepted' ? 'success' : 'close'} size={16} />
            {state.kind === 'accepted' ? 'Added' : 'Dismissed'}
          </span>
        ) : (
          <div className="flex-none flex gap-2">
            <button
              type="button"
              onClick={onReject}
              disabled={busy}
              className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-sm border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={onAccept}
              disabled={busy || !canAccept}
              className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Add
            </button>
          </div>
        )}
      </div>

      {state.kind === 'failed' && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}

      {!settled && (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary-600 dark:text-gold hover:underline"
          >
            {open ? 'Hide details' : 'Edit details'}
          </button>
          <div id={panelId} hidden={!open} className="mt-2 space-y-3">
            {fields.map((field) => field === 'timezone' ? (
              <TimezoneSelect
                key={field}
                id={`${panelId}-${field}`}
                value={String(data[field])}
                onChange={(value) => onChange(field, value)}
                label={reviewFieldLabel(field, data)}
                helpText=""
                compact
              />
            ) : hasDateTimePicker(field, data) ? (
              <DateTimeFields
                key={field}
                id={`${panelId}-${field}`}
                value={data[field]}
                onChange={(value) => onChange(field, value)}
              />
            ) : (
              <div key={field}>
                <label
                  htmlFor={`${panelId}-${field}`}
                  className={`${LABEL_CLASSES} ${isRental(data) ? '' : 'capitalize'}`}
                >
                  {reviewFieldLabel(field, data)}
                </label>
                {field === 'currency' ? (
                  <CurrencySelect
                    id={`${panelId}-${field}`}
                    value={String(data[field])}
                    onChange={(value) => onChange(field, value)}
                    className={INPUT_CLASSES}
                  />
                ) : (
                  <input
                    id={`${panelId}-${field}`}
                    type="text"
                    value={String(data[field])}
                    onChange={(e) => onChange(field, e.target.value)}
                    className={INPUT_CLASSES}
                  />
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </li>
  );
}
