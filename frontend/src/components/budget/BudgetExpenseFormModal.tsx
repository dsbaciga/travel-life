import type { ChangeEvent, FormEvent } from 'react';
import CurrencySelect from '../CurrencySelect';
import ExpenseSplitFields from '../ExpenseSplitFields';
import FormModal from '../FormModal';
import FormModalFooter from '../shared/FormModalFooter';
import { ScanBadge } from '../ReceiptScanButton';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseParticipant,
} from '../../types/expense';
import type { SplitFormState } from '../../utils/expenseSplit';
import type { ScannedField } from '../../utils/receiptPrefill';

export interface ExpenseFormState {
  description: string;
  category: ExpenseCategory;
  amount: string;
  currency: string;
  date: string;
  notes: string;
}

function isExpenseCategory(value: string): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category === value);
}

interface BudgetExpenseFormModalProps {
  isOpen: boolean;
  editingExpenseId: number | null;
  expenseForm: ExpenseFormState;
  onExpenseFormChange: (next: ExpenseFormState) => void;
  isSavingExpense: boolean;
  scannedFields: ScannedField[];
  currencyDefaulted: boolean;
  participants: ExpenseParticipant[];
  splitForm: SplitFormState;
  onSplitFormChange: (next: SplitFormState) => void;
  formerLabels: ReadonlyMap<string, string>;
  shownReceiptUrl: string | null;
  pendingReceipt: File | null;
  formatExpenseDate: (dateStr: string) => string | null;
  onReceiptPicked: (e: ChangeEvent<HTMLInputElement>) => void;
  onRemoveReceipt: () => void;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export default function BudgetExpenseFormModal({
  isOpen,
  editingExpenseId,
  expenseForm,
  onExpenseFormChange,
  isSavingExpense,
  scannedFields,
  currencyDefaulted,
  participants,
  splitForm,
  onSplitFormChange,
  formerLabels,
  shownReceiptUrl,
  pendingReceipt,
  formatExpenseDate,
  onReceiptPicked,
  onRemoveReceipt,
  onClose,
  onSubmit,
}: BudgetExpenseFormModalProps) {
  const isScanned = (field: ScannedField) => scannedFields.includes(field);
  const scannedRing = (field: ScannedField) =>
    isScanned(field) ? ' ring-2 ring-gold/60' : '';

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingExpenseId ? 'Edit expense' : 'Add expense'}
      icon="expense"
      formId="expense-form"
      maxWidth="2xl"
      footer={
        <FormModalFooter
          onCancel={onClose}
          formId="expense-form"
          isSubmitting={isSavingExpense}
          submitLabel={editingExpenseId ? 'Update expense' : 'Add expense'}
          isEditMode={!!editingExpenseId}
        />
      }
    >
      <form id="expense-form" onSubmit={onSubmit} className="space-y-4">
        {scannedFields.length > 0 && (
          <p
            role="status"
            className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-charcoal dark:text-warm-gray"
          >
            Filled in from your receipt. Fields marked &quot;From receipt&quot; were read
            automatically and can be wrong, so check them before saving.
            {currencyDefaulted && ' The receipt showed no currency, so check the currency too.'}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="expense-description" className="label label-required">
              Description{isScanned('description') && <ScanBadge />}
            </label>
            <input
              id="expense-description"
              type="text"
              required
              maxLength={500}
              value={expenseForm.description}
              onChange={(e) =>
                onExpenseFormChange({ ...expenseForm, description: e.target.value })
              }
              className={`input w-full${scannedRing('description')}`}
              placeholder="e.g. Dinner at trattoria"
            />
          </div>

          <div>
            <label htmlFor="expense-category" className="label">
              Category{isScanned('category') && <ScanBadge />}
            </label>
            <select
              id="expense-category"
              value={expenseForm.category}
              onChange={(e) => {
                const value = e.target.value;
                if (isExpenseCategory(value)) {
                  onExpenseFormChange({ ...expenseForm, category: value });
                }
              }}
              className={`input w-full${scannedRing('category')}`}
            >
              {EXPENSE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {EXPENSE_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="expense-amount" className="label label-required">
                Amount{isScanned('amount') && <ScanBadge />}
              </label>
              <input
                id="expense-amount"
                type="number"
                required
                min="0"
                step="0.01"
                value={expenseForm.amount}
                onChange={(e) =>
                  onExpenseFormChange({ ...expenseForm, amount: e.target.value })
                }
                className={`input w-full${scannedRing('amount')}`}
                placeholder="0.00"
              />
            </div>
            <div>
              <label htmlFor="expense-currency" className="label">
                Currency{isScanned('currency') && <ScanBadge />}
              </label>
              <CurrencySelect
                id="expense-currency"
                value={expenseForm.currency}
                onChange={(currency) => onExpenseFormChange({ ...expenseForm, currency })}
                className={`input w-full${scannedRing('currency')}`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="expense-date" className="label">
              Date
              {isScanned('date') && (
                <ScanBadge detail={formatExpenseDate(expenseForm.date) ?? undefined} />
              )}
            </label>
            <input
              id="expense-date"
              type="date"
              value={expenseForm.date}
              onChange={(e) =>
                onExpenseFormChange({ ...expenseForm, date: e.target.value })
              }
              className={`input w-full${scannedRing('date')}`}
            />
          </div>

          {participants.length > 1 && (
            <ExpenseSplitFields
              participants={participants}
              state={splitForm}
              onChange={onSplitFormChange}
              total={Number(expenseForm.amount) || 0}
              currency={expenseForm.currency}
              formerLabels={formerLabels}
            />
          )}

          <div className="sm:col-span-2">
            <label htmlFor="expense-notes" className="label">
              Notes
            </label>
            <textarea
              id="expense-notes"
              rows={2}
              value={expenseForm.notes}
              onChange={(e) =>
                onExpenseFormChange({ ...expenseForm, notes: e.target.value })
              }
              className="input w-full"
              placeholder="Optional notes"
            />
          </div>
        </div>

        <div>
          <span className="label">Receipt photo</span>
          <div className="flex flex-wrap items-center gap-3">
            {shownReceiptUrl && (
              <img
                src={shownReceiptUrl}
                alt="Receipt thumbnail"
                className="h-16 w-16 rounded-lg border border-primary-100 object-cover dark:border-gold/20"
              />
            )}
            <label className="btn-secondary cursor-pointer">
              {shownReceiptUrl ? 'Replace receipt' : 'Attach receipt'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                data-testid="expense-receipt-input"
                onChange={onReceiptPicked}
              />
            </label>
            {shownReceiptUrl && (
              <button type="button" className="btn-secondary" onClick={onRemoveReceipt}>
                Remove receipt
              </button>
            )}
          </div>
          {pendingReceipt && (
            <p className="mt-1 text-xs text-slate dark:text-warm-gray/70">
              The photo is attached when you save.
            </p>
          )}
        </div>
      </form>
    </FormModal>
  );
}
