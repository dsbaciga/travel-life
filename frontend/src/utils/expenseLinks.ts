import type { LinkedExpenseEntity } from '../types/expense';
import type { ChronicleItemType } from './tripLinks';

/** The trip item type each kind of booking an expense can be the cost of opens as. */
export const LINKED_ENTITY_ITEM_TYPES: Record<LinkedExpenseEntity['type'], ChronicleItemType> = {
  activity: 'activity',
  transportation: 'transportation',
  lodging: 'lodging',
  customItem: 'custom',
};

/** How each kind of booking is named next to an expense that is its cost. */
export const LINKED_ENTITY_LABELS: Record<LinkedExpenseEntity['type'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  customItem: 'Custom item',
};
