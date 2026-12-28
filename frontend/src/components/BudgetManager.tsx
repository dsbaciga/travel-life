import { useCallback, useEffect, useRef, useState } from "react";
import CurrencySelect from "./CurrencySelect";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEditFromUrlParam } from "../hooks/useEditFromUrlParam";
import toast from "react-hot-toast";
import { formatCurrency as sharedFormatCurrency } from "../utils/formatCurrency";
import expenseService from "../services/expense.service";
import tripService from "../services/trip.service";
import {
  type TripExpense,
  type CreateExpenseInput,
  type UpdateExpenseInput,
} from "../types/expense";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { formatDateOnly } from "../utils/timezone";
import SettleUpPanel from "./SettleUpPanel";
import {
  buildSplitInput,
  emptySplitState,
  splitStateFromExpense,
  type SplitFormState,
} from "../utils/expenseSplit";
import ReceiptScanButton from "./ReceiptScanButton";
import ReceiptViewer from "./ReceiptViewer";
import { getFullAssetUrl } from "../lib/config";
import type { ReceiptScanResult } from "../services/receiptScan.service";
import { receiptToExpenseForm, type ScannedField } from "../utils/receiptPrefill";
import Icon from "./ui/Icon";
import { LINKED_ENTITY_LABELS } from "../utils/expenseLinks";
import BudgetExpenseFormModal, { type ExpenseFormState } from "./budget/BudgetExpenseFormModal";
import BudgetExpenseList from "./budget/BudgetExpenseList";

/**
 * BudgetManager handles the trip budget and expense tracking tab.
 *
 * Features:
 * - Set / edit / clear the total trip budget (amount + currency)
 * - Budget progress with remaining / over-budget indicator
 * - Expense CRUD (description, category, amount, currency, date, notes)
 * - Per-category spending totals (includes activity/transportation/lodging
 *   costs via the backend budget summary)
 *
 * Currency: the backend converts every costed record into one base currency
 * (the trip owner's home currency, else the trip's budget currency) using the
 * rate frozen at each record's own date. Amounts it could not convert are
 * excluded from the totals and surfaced here explicitly, so a mixed-currency
 * trip never shows a silently wrong number.
 */
interface BudgetManagerProps {
  tripId: number;
  budget: number | null;
  budgetCurrency: string | null;
  /** The trip's own currency, which new expenses start in. */
  defaultCurrency?: string | null;
  onUpdate?: () => void;
}

const EMPTY_EXPENSE_FORM: ExpenseFormState = {
  description: "",
  category: "food",
  amount: "",
  currency: "",
  date: "",
  notes: "",
};

export default function BudgetManager({
  tripId,
  budget,
  budgetCurrency,
  defaultCurrency = null,
  onUpdate,
}: BudgetManagerProps) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  // Budget editing state
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetCurrencyInput, setBudgetCurrencyInput] = useState("");
  const [isSavingBudget, setIsSavingBudget] = useState(false);

  // Expense form state
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState>(EMPTY_EXPENSE_FORM);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [splitForm, setSplitForm] = useState<SplitFormState>(emptySplitState);
  // Receipt scan: which form fields were pre-filled from the photo (marked for review)
  const [scannedFields, setScannedFields] = useState<ScannedField[]>([]);
  const [currencyDefaulted, setCurrencyDefaulted] = useState(false);
  // Receipt photo: a file picked or scanned and held in memory until the expense is saved,
  // the receipt already stored on the expense being edited, and whether to remove it.
  const [pendingReceipt, setPendingReceipt] = useState<File | null>(null);
  const [pendingReceiptUrl, setPendingReceiptUrl] = useState<string | null>(null);
  const [existingReceiptPath, setExistingReceiptPath] = useState<string | null>(null);
  const [removeExistingReceipt, setRemoveExistingReceipt] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<{ path: string; title: string } | null>(null);
  // A ref, not state: a second click in the same tick must not save (or upload) twice.
  const submitLock = useRef(false);
  // Expense notes are clamped to two lines on phones; tapping one expands it.
  const [expandedNotes, setExpandedNotes] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!pendingReceipt) {
      setPendingReceiptUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingReceipt);
    setPendingReceiptUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingReceipt]);

  const { data: expenses = [], isLoading: isExpensesLoading } = useQuery({
    queryKey: ["expenses", tripId],
    queryFn: () => expenseService.getExpensesByTrip(tripId),
    enabled: !!tripId,
  });

  // The owner plus the trip's companions: who can pay and who can share an expense.
  const { data: participants = [] } = useQuery({
    queryKey: ["expense-participants", tripId],
    queryFn: () => expenseService.getParticipants(tripId),
    enabled: !!tripId,
  });
  const participantLabels = new Map(participants.map((p) => [p.key, p.label]));

  // Settle-up names everyone with a share, including people who have left the trip, so
  // the split form can say who it is about to drop. Same key as SettleUpPanel: one fetch.
  const { data: settleUp } = useQuery({
    queryKey: ["settle-up", tripId],
    queryFn: () => expenseService.getSettleUp(tripId),
    enabled: !!tripId,
  });
  const formerLabels = new Map((settleUp?.balances ?? []).map((b) => [b.participant, b.label]));

  const { data: summary } = useQuery({
    queryKey: ["budget-summary", tripId],
    queryFn: () => expenseService.getBudgetSummary(tripId),
    enabled: !!tripId,
  });

  // The backend is authoritative about which currency the totals are in.
  // Only fall back to the trip's own currency while the summary is loading.
  const displayCurrency = summary?.currency || budgetCurrency || "USD";
  const entryCurrency = defaultCurrency || displayCurrency;

  // Delegates to the shared guarded formatter so every call site in the app
  // handles an invalid currency code identically.
  const formatCurrency = useCallback(
    (amount: number, currency?: string | null) =>
      sharedFormatCurrency(amount, currency || displayCurrency),
    [displayCurrency]
  );

  const spent = summary?.spent ?? 0;
  const conversion = summary?.conversion;

  // Compare like with like: `summary.budget` is the budget restated in the
  // same base currency as `spent`. Falls back to the raw prop only while the
  // summary is still loading.
  const comparableBudget = summary ? summary.budget : budget;

  // A budget exists but could not be expressed in the base currency, so no
  // progress figure is meaningful.
  const budgetNotComparable =
    summary !== undefined && summary.budgetOriginal !== null && summary.budget === null;

  // The budget was entered in a different currency than the totals are shown in.
  const budgetWasConverted =
    summary !== undefined &&
    summary.budget !== null &&
    summary.budgetCurrency !== null &&
    summary.budgetCurrency !== summary.currency;

  const remaining = comparableBudget !== null ? comparableBudget - spent : null;
  const percentage =
    comparableBudget && comparableBudget > 0
      ? Math.round((spent / comparableBudget) * 100)
      : 0;
  const isOverBudget = comparableBudget !== null && spent > comparableBudget;
  const isNearBudget = comparableBudget !== null && !isOverBudget && percentage >= 80;

  const unconverted = conversion?.unconverted ?? [];
  const hasEstimates = (conversion?.estimatedCount ?? 0) > 0;

  const progressColor = isOverBudget
    ? "bg-red-500 dark:bg-red-400"
    : isNearBudget
    ? "bg-amber-500 dark:bg-amber-400"
    : "bg-green-500 dark:bg-green-400";

  const refreshData = () => {
    queryClient.invalidateQueries({ queryKey: ["expenses", tripId] });
    queryClient.invalidateQueries({ queryKey: ["budget-summary", tripId] });
    queryClient.invalidateQueries({ queryKey: ["settle-up", tripId] });
    queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
    onUpdate?.();
  };

  // -------------------------------------------------------------------------
  // Budget handlers
  // -------------------------------------------------------------------------

  const openBudgetEditor = () => {
    setBudgetAmount(budget !== null ? String(budget) : "");
    setBudgetCurrencyInput(budgetCurrency || displayCurrency);
    setIsEditingBudget(true);
  };

  const handleSaveBudget = async () => {
    const parsedAmount = budgetAmount.trim() === "" ? null : Number(budgetAmount);
    if (parsedAmount !== null && (isNaN(parsedAmount) || parsedAmount < 0)) {
      toast.error("Budget must be a positive number");
      return;
    }
    const currency = budgetCurrencyInput.trim().toUpperCase();
    if (parsedAmount !== null && currency.length !== 3) {
      toast.error("Choose a currency");
      return;
    }

    setIsSavingBudget(true);
    try {
      await tripService.updateTrip(tripId, {
        budget: parsedAmount,
        budgetCurrency: parsedAmount !== null ? currency : null,
      });
      toast.success(parsedAmount !== null ? "Budget saved" : "Budget removed");
      setIsEditingBudget(false);
      refreshData();
    } catch {
      toast.error("Couldn't save budget. Try again.");
    } finally {
      setIsSavingBudget(false);
    }
  };

  const handleRemoveBudget = async () => {
    const confirmed = await confirm({
      title: "Remove budget",
      message: "The budget for this trip is removed. Your expenses stay.",
      confirmLabel: "Remove budget",
      variant: "danger",
    });
    if (!confirmed) return;

    setIsSavingBudget(true);
    try {
      await tripService.updateTrip(tripId, { budget: null, budgetCurrency: null });
      toast.success("Budget removed");
      setIsEditingBudget(false);
      refreshData();
    } catch {
      toast.error("Couldn't remove budget. Try again.");
    } finally {
      setIsSavingBudget(false);
    }
  };

  // -------------------------------------------------------------------------
  // Expense handlers
  // -------------------------------------------------------------------------

  const openCreateExpenseForm = () => {
    setEditingExpenseId(null);
    setScannedFields([]);
    setCurrencyDefaulted(false);
    resetReceiptState();
    setExpenseForm({ ...EMPTY_EXPENSE_FORM, currency: entryCurrency });
    setSplitForm(emptySplitState());
    setShowExpenseForm(true);
  };

  const openEditExpenseForm = (expense: TripExpense) => {
    setEditingExpenseId(expense.id);
    setScannedFields([]);
    setCurrencyDefaulted(false);
    resetReceiptState();
    setExistingReceiptPath(expense.receiptPath ?? null);
    setExpenseForm({
      description: expense.description,
      category: expense.category,
      amount: String(expense.amount),
      currency: expense.currency || "",
      date: expense.date ? expense.date.substring(0, 10) : "",
      notes: expense.notes || "",
    });
    setSplitForm(splitStateFromExpense(expense));
    setShowExpenseForm(true);
  };

  // Deep link from the Chronicle inspector (?edit=<expense id>) opens that expense's form.
  useEditFromUrlParam(expenses, openEditExpenseForm, { loading: isExpensesLoading });

  const closeExpenseForm = () => {
    setShowExpenseForm(false);
    setEditingExpenseId(null);
    setExpenseForm(EMPTY_EXPENSE_FORM);
    setSplitForm(emptySplitState());
    setScannedFields([]);
    setCurrencyDefaulted(false);
    resetReceiptState();
  };

  function resetReceiptState() {
    setPendingReceipt(null);
    setExistingReceiptPath(null);
    setRemoveExistingReceipt(false);
  }

  // Open the normal "Add Expense" form pre-filled from a scanned receipt.
  // Nothing is saved here; the user reviews and submits as usual.
  const handleReceiptScanned = (result: ReceiptScanResult, file: File) => {
    const prefill = receiptToExpenseForm(result, {
      category: EMPTY_EXPENSE_FORM.category,
      currency: entryCurrency,
    });
    setEditingExpenseId(null);
    setExpenseForm({
      ...EMPTY_EXPENSE_FORM,
      description: prefill.description,
      category: prefill.category,
      amount: prefill.amount,
      currency: prefill.currency,
      date: prefill.date,
    });
    setSplitForm(emptySplitState());
    setScannedFields(prefill.scanned);
    setCurrencyDefaulted(prefill.currencyDefaulted);
    // Keep the photo in memory; it is uploaded only once the expense is saved.
    resetReceiptState();
    setPendingReceipt(file);
    setShowExpenseForm(true);
  };

  const toggleNotes = (id: number) =>
    setExpandedNotes((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const handleSubmitExpense = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitLock.current) return;

    const amount = Number(expenseForm.amount);
    if (!expenseForm.description.trim()) {
      toast.error("Description is required");
      return;
    }
    if (isNaN(amount) || amount < 0) {
      toast.error("Amount must be a positive number");
      return;
    }
    const currency = expenseForm.currency.trim().toUpperCase();
    if (currency && currency.length !== 3) {
      toast.error("Choose a currency");
      return;
    }

    // Built before saving so a bad split is refused without creating a half-saved expense.
    const editingExpense = expenses.find((item) => item.id === editingExpenseId);
    const splitResult = buildSplitInput(
      splitForm,
      participants.map((p) => p.key),
      amount,
      !!editingExpense && (editingExpense.paidBy !== null || editingExpense.splits.length > 0)
    );
    if (!splitResult.ok) {
      toast.error(splitResult.error);
      return;
    }

    // Fixed now: the receipt belongs to the expense saved by THIS submit, even if the
    // form state is reset (or reused for another expense) before the upload finishes.
    const receiptFile = pendingReceipt;
    const removeReceipt = removeExistingReceipt && !receiptFile;

    submitLock.current = true;
    setIsSavingExpense(true);
    try {
      let savedExpenseId: number;
      if (editingExpenseId) {
        const updateData: UpdateExpenseInput = {
          description: expenseForm.description.trim(),
          category: expenseForm.category,
          amount,
          currency: currency || null,
          date: expenseForm.date || null,
          notes: expenseForm.notes.trim() || null,
        };
        await expenseService.updateExpense(tripId, editingExpenseId, updateData);
        savedExpenseId = editingExpenseId;
        toast.success("Expense updated");
      } else {
        const createData: CreateExpenseInput = {
          description: expenseForm.description.trim(),
          category: expenseForm.category,
          amount,
          currency: currency || null,
          date: expenseForm.date || undefined,
          notes: expenseForm.notes.trim() || undefined,
        };
        const created = await expenseService.createExpense(tripId, createData);
        savedExpenseId = created.id;
        toast.success("Expense added");
      }
      // Each follow-up runs on its own: one failing never skips the other or loses the expense.
      if (splitResult.input) {
        try {
          await expenseService.setExpenseSplit(tripId, savedExpenseId, splitResult.input);
        } catch {
          toast.error("Expense saved, but the split could not be saved");
        }
      }
      if (receiptFile || removeReceipt) {
        try {
          if (receiptFile) {
            await expenseService.uploadReceipt(tripId, savedExpenseId, receiptFile);
          } else {
            await expenseService.deleteReceipt(tripId, savedExpenseId);
          }
        } catch {
          toast.error(
            receiptFile
              ? "The expense was saved, but the receipt photo was not attached. Edit the expense and choose Attach receipt to try again."
              : "The expense was saved, but the receipt photo could not be removed. Edit the expense and try Remove again."
          );
        }
      }
      closeExpenseForm();
      refreshData();
    } catch {
      toast.error(editingExpenseId ? "Couldn't update expense. Try again." : "Couldn't add expense. Try again.");
    } finally {
      submitLock.current = false;
      setIsSavingExpense(false);
    }
  };

  const handleReceiptPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPendingReceipt(file);
    setRemoveExistingReceipt(false);
  };

  const handleRemoveReceipt = () => {
    setPendingReceipt(null);
    if (existingReceiptPath) setRemoveExistingReceipt(true);
  };

  const shownReceiptUrl =
    pendingReceiptUrl ?? (existingReceiptPath && !removeExistingReceipt ? getFullAssetUrl(existingReceiptPath) : null);

  const handleDeleteExpense = async (expense: TripExpense) => {
    const confirmed = await confirm({
      title: "Delete expense",
      message: expense.linkedEntity
        ? `"${expense.description}" is deleted. This clears the cost of "${expense.linkedEntity.name}"; the ${LINKED_ENTITY_LABELS[expense.linkedEntity.type].toLowerCase()} itself stays. You can't undo this.`
        : `"${expense.description}" is deleted. You can't undo this.`,
      confirmLabel: "Delete expense",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await expenseService.deleteExpense(tripId, expense.id);
      toast.success("Expense deleted");
      if (editingExpenseId === expense.id) closeExpenseForm();
      refreshData();
    } catch {
      toast.error("Couldn't delete expense. Try again.");
    }
  };

  const formatExpenseDate = (date: string | null) =>
    // An expense date is a calendar date, not an instant — see formatDateOnly.
    formatDateOnly(date, { year: "numeric", month: "short", day: "numeric" });

  const breakdownEntries = summary
    ? Object.entries(summary.breakdown).filter(([, amount]) => amount > 0)
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-charcoal dark:text-white">
          Budget and expenses
        </h2>
        <div className="flex flex-wrap gap-2">
          <ReceiptScanButton
            tripId={tripId}
            disabled={editingExpenseId !== null || isSavingExpense}
            onScanned={handleReceiptScanned}
          />
          <button
            type="button"
            onClick={openCreateExpenseForm}
            className="btn-primary btn-sm"
          >
            <Icon name="add" size={16} />
            Add expense
          </button>
        </div>
      </div>

      {/* Budget Overview */}
      <div className="bg-parchment dark:bg-navy-900/60 rounded-2xl border border-gray-200 dark:border-dusk-700 p-4 sm:p-6">
        {!isEditingBudget ? (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate dark:text-warm-gray/70 mb-1">
                  Trip budget
                </p>
                {budget !== null ? (
                  <>
                    <p className="text-2xl sm:text-3xl break-words [overflow-wrap:anywhere] font-bold font-display tabular-nums text-charcoal dark:text-warm-gray">
                      {formatCurrency(budget, budgetCurrency)}
                      <span className="text-sm font-body font-normal text-slate dark:text-warm-gray/70 ml-2">
                        {budgetCurrency || displayCurrency}
                      </span>
                    </p>
                    {budgetWasConverted && summary?.budget !== null && (
                      <p className="text-sm text-slate dark:text-warm-gray/70 mt-1">
                        ≈ {formatCurrency(summary?.budget ?? 0)} {displayCurrency}
                        <span className="ml-1 text-xs">(at today&apos;s rate)</span>
                      </p>
                    )}
                    {budgetNotComparable && (
                      <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
                        Couldn't convert this budget to {displayCurrency}, so progress
                        is unavailable.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-slate dark:text-warm-gray/70">
                    No budget set for this trip
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 sm:flex-shrink-0">
                <button
                  type="button"
                  onClick={openBudgetEditor}
                  className="btn-secondary btn-sm"
                >
                  {budget !== null ? "Edit budget" : "Set budget"}
                </button>
                {budget !== null && (
                  <button
                    type="button"
                    onClick={handleRemoveBudget}
                    disabled={isSavingBudget}
                    className="px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* Progress / remaining indicator */}
            <div className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-2">
                <span
                  className={`text-lg font-semibold tabular-nums ${
                    isOverBudget
                      ? "text-red-600 dark:text-red-400"
                      : isNearBudget
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-charcoal dark:text-warm-gray"
                  }`}
                >
                  {formatCurrency(spent)} spent
                  <span className="ml-2 text-sm font-normal text-slate dark:text-warm-gray/70">
                    {displayCurrency}
                    {hasEstimates && " (estimated)"}
                  </span>
                </span>
                {comparableBudget !== null && (
                  <span
                    className={`text-sm font-medium tabular-nums ${
                      isOverBudget
                        ? "text-red-600 dark:text-red-400"
                        : "text-slate dark:text-warm-gray/70"
                    }`}
                  >
                    {remaining !== null && remaining >= 0
                      ? `${formatCurrency(remaining)} remaining`
                      : `${formatCurrency(Math.abs(remaining ?? 0))} over budget`}
                  </span>
                )}
              </div>
              {comparableBudget !== null && comparableBudget > 0 && (
                <div
                  className="h-3 bg-slate/10 dark:bg-navy-900 rounded-full overflow-hidden"
                  role="progressbar"
                  aria-valuenow={percentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Budget used"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ease-out ${progressColor}`}
                    style={{ width: `${Math.min(percentage, 100)}%` }}
                  />
                </div>
              )}
              <p className="mt-2 text-xs text-slate dark:text-warm-gray/60">
                Includes activity, transport and stay costs plus
                recorded expenses, converted to {displayCurrency} at the rate
                in effect on each item&apos;s date.
              </p>
              <p className="mt-1 text-xs text-slate dark:text-warm-gray/60">
                New expenses start in {entryCurrency}.{" "}
                <Link
                  to={`/trips/${tripId}/edit`}
                  className="text-primary-700 dark:text-gold hover:underline"
                >
                  Change the trip currency
                </Link>
              </p>

              {/* Conversion caveats — never let a total look more precise than it is */}
              {unconverted.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-900/20">
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                    Not included in the total
                  </p>
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-400/90">
                    No exchange rate was available for these amounts, so they
                    are listed separately rather than added in:
                  </p>
                  <ul className="mt-2 space-y-1">
                    {unconverted.map((item) => (
                      <li
                        key={item.currency}
                        className="text-sm text-amber-800 dark:text-amber-300"
                      >
                        {formatCurrency(item.amount, item.currency)}{" "}
                        {item.currency}
                        <span className="ml-1 text-xs text-amber-700 dark:text-amber-400/90">
                          ({item.count} {item.count === 1 ? "item" : "items"})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {hasEstimates && unconverted.length === 0 && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                  {conversion?.estimatedCount}{" "}
                  {conversion?.estimatedCount === 1 ? "amount has" : "amounts have"}{" "}
                  no date recorded, so today&apos;s rate was used instead of the
                  rate on the day — the total is approximate.
                </p>
              )}

              {(conversion?.assumedBaseCount ?? 0) > 0 && (
                <p className="mt-2 text-xs text-slate dark:text-warm-gray/60">
                  {conversion?.assumedBaseCount}{" "}
                  {conversion?.assumedBaseCount === 1 ? "item has" : "items have"}{" "}
                  no currency recorded and {conversion?.assumedBaseCount === 1 ? "is" : "are"}{" "}
                  counted as {displayCurrency}.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div>
            <p className="text-sm font-medium text-slate dark:text-warm-gray/70 mb-3">
              {budget !== null ? "Edit trip budget" : "Set trip budget"}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label htmlFor="budget-amount" className="label">
                  Amount
                </label>
                <input
                  id="budget-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(e.target.value)}
                  className="input w-full"
                  placeholder="e.g. 2500"
                />
              </div>
              <div className="w-full sm:w-56">
                <label htmlFor="budget-currency" className="label">
                  Currency
                </label>
                <CurrencySelect
                  id="budget-currency"
                  value={budgetCurrencyInput}
                  onChange={setBudgetCurrencyInput}
                  className="input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setIsEditingBudget(false)}
                className="btn-secondary"
                disabled={isSavingBudget}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveBudget}
                className="btn-primary"
                disabled={isSavingBudget}
              >
                {isSavingBudget ? "Saving…" : "Save budget"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Category Totals */}
      {breakdownEntries.length > 0 && (
        <div>
          <h3 className="font-display font-semibold text-lg text-charcoal dark:text-white mb-3">
            Spending by category
          </h3>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {breakdownEntries.map(([category, amount]) => (
              <div
                key={category}
                className="min-w-0 bg-white dark:bg-navy-900/60 rounded-xl border border-gray-200 dark:border-dusk-700 p-3"
              >
                <p className="text-xs font-medium text-slate dark:text-warm-gray/70 capitalize mb-1">
                  {category}
                </p>
                <p className="text-lg font-semibold tabular-nums break-words [overflow-wrap:anywhere] text-charcoal dark:text-warm-gray">
                  {formatCurrency(amount)}
                </p>
                {/* Share of everything spent */}
                {spent > 0 && (
                  <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-dusk-700">
                    <div
                      className="h-full rounded-full bg-primary-500 dark:bg-gold"
                      style={{ width: `${Math.min(100, (amount / spent) * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Who owes whom */}
      <SettleUpPanel tripId={tripId} />

      {/* Expense Form */}
      <BudgetExpenseFormModal
        isOpen={showExpenseForm}
        editingExpenseId={editingExpenseId}
        expenseForm={expenseForm}
        onExpenseFormChange={setExpenseForm}
        isSavingExpense={isSavingExpense}
        scannedFields={scannedFields}
        currencyDefaulted={currencyDefaulted}
        participants={participants}
        splitForm={splitForm}
        onSplitFormChange={setSplitForm}
        formerLabels={formerLabels}
        shownReceiptUrl={shownReceiptUrl}
        pendingReceipt={pendingReceipt}
        formatExpenseDate={formatExpenseDate}
        onReceiptPicked={handleReceiptPicked}
        onRemoveReceipt={handleRemoveReceipt}
        onClose={closeExpenseForm}
        onSubmit={handleSubmitExpense}
      />

      {/* Expense List */}
      <BudgetExpenseList
        tripId={tripId}
        expenses={expenses}
        isLoading={isExpensesLoading}
        displayCurrency={displayCurrency}
        participantLabels={participantLabels}
        expandedNotes={expandedNotes}
        formatCurrency={formatCurrency}
        formatExpenseDate={formatExpenseDate}
        onToggleNotes={toggleNotes}
        onAddExpense={openCreateExpenseForm}
        onEditExpense={openEditExpenseForm}
        onDeleteExpense={handleDeleteExpense}
        onViewReceipt={setViewingReceipt}
      />

      {viewingReceipt && (
        <ReceiptViewer
          path={viewingReceipt.path}
          title={viewingReceipt.title}
          onClose={() => setViewingReceipt(null)}
        />
      )}
      <ConfirmDialogComponent />
    </div>
  );
}
