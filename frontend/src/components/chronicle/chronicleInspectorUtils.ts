import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { EntityType } from '../../types/entityLink';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '../../types/expense';
import { tripCitiesQueryKey } from '../../hooks/usePlaces';
import type { SplitFormState } from '../../utils/expenseSplit';
import type { InspectorFormState } from './inspectorForm';

/** Validation messages by form field, shown next to the field. */
export type FormErrors = Partial<Record<keyof InspectorFormState, string>>;

/** The id suffix of the input for each field that can show an error. */
export const FIELD_IDS: Partial<Record<keyof InspectorFormState, string>> = {
  name: 'name',
  date: 'day',
  endAt: 'end',
  arrivalAt: 'arrival',
  cost: 'cost',
  notes: 'notes',
  dish: 'dish',
};

/** The time offered when an all-day item becomes a timed one, as the full form's fallback. */
export const DEFAULT_TIMED_START = '12:00';

export const LINKABLE_ENTITY_TYPE: Partial<Record<ChronicleBlock['entityType'], EntityType>> = {
  activity: 'ACTIVITY',
  transportation: 'TRANSPORTATION',
  lodging: 'LODGING',
  journal: 'JOURNAL_ENTRY',
  custom: 'CUSTOM_ITEM',
};

/** Two split forms say the same thing: the same payer and method, and the same typed shares. */
export function sameSplit(a: SplitFormState, b: SplitFormState): boolean {
  if (a.paidBy !== b.paidBy || a.method !== b.method) return false;
  const same = <T,>(left: Record<string, T>, right: Record<string, T>, empty: T) =>
    [...new Set([...Object.keys(left), ...Object.keys(right)])].every(
      (key) => (left[key] ?? empty) === (right[key] ?? empty)
    );
  return (
    same(a.included, b.included, false) &&
    same(a.amounts, b.amounts, '') &&
    same(a.percentages, b.percentages, '')
  );
}

export function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

export function isExpenseCategory(value: string): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category === value);
}

/** Query keys that change when a block is saved or deleted. Matches the keys the trip page reads. */
export function queryKeysFor(entityType: ChronicleBlock['entityType'], tripId: number): unknown[][] {
  const money: unknown[][] = [
    ['expenses', tripId],
    ['budget-summary', tripId],
    ['settle-up', tripId],
  ];
  // An item's place decides where it sits in the Places view.
  const cities: unknown[][] = [[...tripCitiesQueryKey(tripId)]];
  switch (entityType) {
    case 'activity':
      return [['activities', tripId], ...money, ...cities];
    case 'transportation':
      return [['transportation', tripId], ...money, ...cities];
    case 'lodging':
      return [['lodging', tripId], ...money, ...cities];
    case 'food':
      return [['food-log'], ...cities];
    case 'journal':
      return [['journal', tripId], ...cities];
    case 'expense':
      return [...money, ['trip', tripId]];
    case 'custom':
      return [['customItems', tripId], ...money, ...cities];
  }
}
