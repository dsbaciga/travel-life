import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { IconName } from '../ui/Icon';

export type ChronicleEntityKind = ChronicleBlock['entityType'];

interface ChronicleTypeStyle {
  /** The name of the kind, as users read it. */
  label: string;
  /** The same icon the Timeline, Daily view and Cities use for this kind (`ENTITY_TYPE_CONFIG`). */
  icon: IconName;
  /** Tinted badge: background and icon colour, both themes (matches `daily-view/utils` `getTypeColors`). */
  badge: string;
}

/** One source for what each kind of Chronicle item is called and how it looks. */
export const CHRONICLE_TYPES: Record<ChronicleEntityKind, ChronicleTypeStyle> = {
  activity: {
    label: 'Activity',
    icon: 'activity',
    badge: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  },
  transportation: {
    label: 'Transport',
    icon: 'transportation',
    badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  },
  lodging: {
    label: 'Stay',
    icon: 'lodging',
    badge: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  },
  food: {
    label: 'Meal',
    icon: 'food',
    badge: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  },
  journal: {
    label: 'Journal',
    icon: 'journal',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  },
  expense: {
    label: 'Expense',
    icon: 'expense',
    badge: 'bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300',
  },
  custom: {
    label: 'Custom',
    icon: 'custom',
    badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300',
  },
};

/**
 * A block's subtitle without what the row already says: the kind ("Expense · Food" becomes "Food",
 * "Food log" goes) and the place, when the place chip shows it.
 */
export function chronicleSubtitle(block: ChronicleBlock): string | null {
  if (!block.subtitle) return null;
  const drop = new Set(
    [CHRONICLE_TYPES[block.entityType].label, 'Food log', block.place?.name, block.endPlace?.name]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLowerCase())
  );
  const parts = block.subtitle.split(' · ').filter((part) => !drop.has(part.trim().toLowerCase()));
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** What a kind is called ("Meal", "Stay"). */
export function chronicleTypeLabel(kind: ChronicleEntityKind): string {
  return CHRONICLE_TYPES[kind].label;
}

/**
 * Splits a day's blocks into the ones with a time and the ones without ("Also today": expenses,
 * meals with only a day, ongoing stays). Order is kept within each group.
 */
export function splitAlsoToday(blocks: ChronicleBlock[]): { timed: ChronicleBlock[]; alsoToday: ChronicleBlock[] } {
  return {
    timed: blocks.filter((block) => block.time),
    alsoToday: blocks.filter((block) => !block.time),
  };
}
