import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import expenseService from '../../services/expense.service';
import { useExpenseParticipants } from '../../hooks/useExpenseParticipants';
import type { TripExpense } from '../../types/expense';
import type { SplitFormState } from '../../utils/expenseSplit';
import { LINKED_ENTITY_ITEM_TYPES, LINKED_ENTITY_LABELS } from '../../utils/expenseLinks';
import { tripLinks } from '../../utils/tripLinks';
import { getFullAssetUrl } from '../../lib/config';
import formatCurrency from '../../utils/formatCurrency';
import ExpenseSplitFields from '../ExpenseSplitFields';
import ReceiptViewer from '../ReceiptViewer';
import Icon from '../ui/Icon';

const labelClass = 'label text-xs mb-1';

/**
 * "Paid by" and "Split with travel companions". Fully controlled: the caller turns `state` into the
 * payload with `buildSplitInput` when it saves. Left out when the trip has no companions.
 */
export function ExpenseSplitSection({
  tripId,
  state,
  onChange,
  total,
  currency,
}: {
  tripId: number;
  state: SplitFormState;
  onChange: (next: SplitFormState) => void;
  total: number;
  currency: string;
}) {
  const { data: participants = [] } = useExpenseParticipants(tripId);
  // Settle-up names everyone with a share, including people who have left the trip, so the form can
  // say who a re-split would drop. Same key as the settle-up panel: one fetch.
  const { data: settleUp } = useQuery({
    queryKey: ['settle-up', tripId],
    queryFn: () => expenseService.getSettleUp(tripId),
    enabled: Boolean(tripId) && participants.length > 1,
  });
  if (participants.length <= 1) return null;
  const formerLabels = new Map((settleUp?.balances ?? []).map((b) => [b.participant, b.label]));
  return (
    <ExpenseSplitFields
      participants={participants}
      state={state}
      onChange={onChange}
      total={total}
      currency={currency}
      formerLabels={formerLabels}
    />
  );
}

/**
 * The receipt photo of an expense: attach, replace, remove. Nothing is uploaded here; the picked
 * file is held by the caller until the expense is saved. Viewing a stored receipt opens it full size.
 */
export function ExpenseReceiptField({
  idPrefix,
  title,
  existingPath,
  file,
  removed,
  onPick,
  onRemove,
}: {
  idPrefix: string;
  /** Names the receipt for screen readers and the viewer. */
  title: string;
  /** The receipt already stored on the expense, or null. */
  existingPath: string | null;
  /** A file picked or scanned and waiting for the save. */
  file: File | null;
  /** The stored receipt is to be removed on save. */
  removed: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const storedUrl = existingPath && !removed ? getFullAssetUrl(existingPath) : null;
  const shownUrl = previewUrl ?? storedUrl;
  const hasReceipt = Boolean(file) || Boolean(existingPath && !removed);

  return (
    <div>
      <span className={labelClass}>Receipt photo</span>
      <div className="flex flex-wrap items-center gap-2">
        {shownUrl &&
          (file ? (
            <img
              src={shownUrl}
              alt="Receipt thumbnail"
              className="h-12 w-12 rounded-lg border border-primary-100 object-cover dark:border-gold/20"
            />
          ) : (
            <button
              type="button"
              onClick={() => setViewing(true)}
              aria-label={`View receipt for ${title}`}
              className="rounded-lg focus-ring"
            >
              <img
                src={shownUrl}
                alt="Receipt thumbnail"
                className="h-12 w-12 rounded-lg border border-primary-100 object-cover dark:border-gold/20"
              />
            </button>
          ))}
        <label className="btn btn-secondary btn-sm cursor-pointer">
          {hasReceipt ? 'Replace receipt' : 'Attach receipt'}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            data-testid={`${idPrefix}-receipt-input`}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) onPick(picked);
            }}
          />
        </label>
        {hasReceipt && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRemove}>
            Remove receipt
          </button>
        )}
      </div>
      {file && <p className="mt-1 text-xs text-slate dark:text-dusk-400">The photo is attached when you save.</p>}
      {viewing && existingPath && (
        <ReceiptViewer path={existingPath} title={title} onClose={() => setViewing(false)} />
      )}
    </div>
  );
}

/** What an expense costs in the trip's currency, or that it could not be converted. */
export function ExpenseConvertedAmount({
  expense,
  displayCurrency,
}: {
  expense: TripExpense;
  displayCurrency: string;
}) {
  if (!expense.currency || expense.currency === displayCurrency) return null;
  if (expense.baseAmount !== null && expense.baseCurrency === displayCurrency) {
    return (
      <span className="block text-xs font-normal tabular-nums text-slate dark:text-dusk-400" data-testid="expense-converted">
        ≈ {formatCurrency(expense.baseAmount, expense.baseCurrency)}
      </span>
    );
  }
  return (
    <span className="block text-xs font-normal text-amber-700 dark:text-amber-400" data-testid="expense-converted">
      Not converted
    </span>
  );
}

/**
 * The expense rows of the Details panel: who paid and how it is split, the booking it is the cost
 * of, and its receipt. Renders `dl` rows, so it sits inside the panel's details list.
 */
export function ExpenseViewRows({ tripId, expense }: { tripId: number; expense: TripExpense }) {
  const [viewing, setViewing] = useState(false);
  const { data: participants = [] } = useExpenseParticipants(tripId, Boolean(expense.paidBy));
  const labels = new Map(participants.map((p) => [p.key, p.label]));
  const linked = expense.linkedEntity;
  return (
    <>
      {expense.paidBy && (
        <div className="col-span-2">
          <dt className="text-slate dark:text-dusk-400">Paid by</dt>
          <dd className="mt-0.5 font-semibold text-charcoal dark:text-white">
            {labels.get(expense.paidBy) ?? 'Someone'}
            {expense.splits.length > 1 && ` · split ${expense.splits.length} ways`}
          </dd>
        </div>
      )}
      {linked && (
        <div className="col-span-2">
          <dt className="text-slate dark:text-dusk-400">Cost of</dt>
          <dd className="mt-0.5">
            <Link
              to={tripLinks.itemUrl(tripId, { type: LINKED_ENTITY_ITEM_TYPES[linked.type], id: linked.id })}
              className="font-semibold text-primary-600 hover:underline dark:text-teal-300"
              title={`This is the cost of ${linked.name}. Edit the ${LINKED_ENTITY_LABELS[linked.type].toLowerCase()} to change its details.`}
              data-testid="linked-booking-badge"
            >
              {LINKED_ENTITY_LABELS[linked.type]}: {linked.name}
            </Link>
          </dd>
        </div>
      )}
      {expense.receiptPath && (
        <div className="col-span-2">
          <dt className="text-slate dark:text-dusk-400">Receipt</dt>
          <dd className="mt-0.5">
            <button type="button" onClick={() => setViewing(true)} className="btn-link-sm">
              <Icon name="receipt" size={16} />
              View receipt
            </button>
          </dd>
        </div>
      )}
      {viewing && expense.receiptPath && (
        <ReceiptViewer path={expense.receiptPath} title={expense.description} onClose={() => setViewing(false)} />
      )}
    </>
  );
}
