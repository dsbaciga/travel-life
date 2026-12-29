import { Link } from 'react-router';
import { EXPENSE_CATEGORY_LABELS, type TripExpense } from '../../types/expense';
import EmptyState from '../EmptyState';
import { ListItemSkeleton } from '../SkeletonLoader';
import Icon from '../ui/Icon';
import { tripLinks } from '../../utils/tripLinks';
import { LINKED_ENTITY_ITEM_TYPES, LINKED_ENTITY_LABELS } from '../../utils/expenseLinks';

interface BudgetExpenseListProps {
  tripId: number;
  expenses: TripExpense[];
  isLoading: boolean;
  displayCurrency: string;
  participantLabels: Map<string, string>;
  expandedNotes: Set<number>;
  formatCurrency: (amount: number, currency?: string | null) => string;
  formatExpenseDate: (dateStr: string) => string | null;
  onToggleNotes: (expenseId: number) => void;
  onAddExpense: () => void;
  onEditExpense: (expense: TripExpense) => void;
  onDeleteExpense: (expense: TripExpense) => void;
  onViewReceipt: (receipt: { path: string; title: string }) => void;
}

export default function BudgetExpenseList({
  tripId,
  expenses,
  isLoading,
  displayCurrency,
  participantLabels,
  expandedNotes,
  formatCurrency,
  formatExpenseDate,
  onToggleNotes,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
  onViewReceipt,
}: BudgetExpenseListProps) {
  return (
    <div>
      <h3 className="font-body font-semibold text-lg text-charcoal dark:text-warm-gray mb-3">
        Expenses{expenses.length > 0 ? ` (${expenses.length})` : ''}
      </h3>

      {isLoading ? (
        <ListItemSkeleton count={3} />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon="expense"
          message="No expenses recorded yet"
          subMessage="Add expenses to track your trip spending."
          actionLabel="Add expense"
          onAction={onAddExpense}
        />
      ) : (
        <div className="space-y-3">
          {expenses.map((expense) => (
            <div
              key={expense.id}
              className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 bg-white dark:bg-navy-700/50 rounded-xl border border-primary-100 dark:border-gold/20 p-4 hover:shadow-md transition-shadow duration-200"
            >
              <div className="min-w-0 sm:flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-charcoal dark:text-warm-gray break-words">
                    {expense.description}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary-50 text-primary-700 dark:bg-navy-900 dark:text-gold capitalize">
                    {EXPENSE_CATEGORY_LABELS[expense.category] ?? expense.category}
                  </span>
                  {expense.linkedEntity && (
                    <Link
                      to={tripLinks.itemUrl(tripId, {
                        type: LINKED_ENTITY_ITEM_TYPES[expense.linkedEntity.type],
                        id: expense.linkedEntity.id,
                      })}
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border border-primary-200 text-primary-700 hover:bg-primary-50 dark:border-gold/30 dark:text-gold dark:hover:bg-navy-900"
                      title={`This is the cost of ${expense.linkedEntity.name}. Edit the ${LINKED_ENTITY_LABELS[expense.linkedEntity.type]} to change its details.`}
                      data-testid="linked-booking-badge"
                    >
                      {LINKED_ENTITY_LABELS[expense.linkedEntity.type]}: {expense.linkedEntity.name}
                    </Link>
                  )}
                </div>
                <div className="mt-1 text-sm text-slate dark:text-warm-gray/70 flex items-center gap-2 flex-wrap">
                  {expense.date && <span>{formatExpenseDate(expense.date)}</span>}
                  {expense.paidBy && (
                    <span>
                      Paid by {participantLabels.get(expense.paidBy) ?? 'someone'}
                      {expense.splits.length > 1 && ` · split ${expense.splits.length} ways`}
                    </span>
                  )}
                  {expense.notes && (
                    <button
                      type="button"
                      onClick={() => onToggleNotes(expense.id)}
                      aria-expanded={expandedNotes.has(expense.id)}
                      title={expense.notes}
                      className={`touch-compact w-full min-w-0 text-left break-words [overflow-wrap:anywhere] sm:w-auto sm:max-w-xs sm:truncate ${
                        expandedNotes.has(expense.id)
                          ? 'sm:whitespace-normal'
                          : 'line-clamp-2 sm:line-clamp-none'
                      }`}
                    >
                      {expense.notes}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 sm:justify-end sm:flex-shrink-0">
                <div className="text-right">
                  <span className="block font-semibold tabular-nums text-charcoal dark:text-warm-gray whitespace-nowrap">
                    {formatCurrency(expense.amount, expense.currency)}
                  </span>
                  {expense.currency &&
                    expense.currency !== displayCurrency &&
                    (expense.baseAmount !== null && expense.baseCurrency === displayCurrency ? (
                      <span className="block text-xs tabular-nums text-slate dark:text-warm-gray/60 whitespace-nowrap">
                        ≈ {formatCurrency(expense.baseAmount, expense.baseCurrency)}
                      </span>
                    ) : (
                      <span className="block text-xs text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        not converted
                      </span>
                    ))}
                </div>
                <div className="flex gap-1">
                  {expense.receiptPath && (
                    <button
                      type="button"
                      onClick={() =>
                        onViewReceipt({
                          path: expense.receiptPath as string,
                          title: expense.description,
                        })
                      }
                      className="p-1.5 rounded-lg text-slate hover:text-primary-600 dark:text-warm-gray/50 dark:hover:text-gold hover:bg-primary-50 dark:hover:bg-navy-700 transition-colors"
                      aria-label={`View receipt for ${expense.description}`}
                      title="View receipt"
                    >
                      <Icon name="receipt" size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditExpense(expense)}
                    className="p-1.5 rounded-lg text-slate hover:text-primary-600 dark:text-warm-gray/50 dark:hover:text-gold hover:bg-primary-50 dark:hover:bg-navy-700 transition-colors"
                    aria-label={`Edit ${expense.description}`}
                  >
                    <Icon name="edit" size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(expense)}
                    className="p-1.5 rounded-lg text-slate hover:text-red-600 dark:text-warm-gray/50 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                    aria-label={`Delete ${expense.description}`}
                  >
                    <Icon name="delete" size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
