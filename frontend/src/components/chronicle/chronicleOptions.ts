import { TRANSPORTATION_TYPES, type TransportationType } from '../../types/transportation';
import { LODGING_TYPES, type LodgingType } from '../../types/lodging';
import { LODGING_TYPE_LABELS, TRANSPORTATION_TYPE_LABELS } from '../../lib/entityConfig';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from '../../types/expense';
import { getTimezoneOptions } from '../../utils/timezone';
import type { ChronicleBlock } from '../../utils/dayChronicle';

/**
 * Option lists shared by the Inspector and the Add to Day composer, so both offer the same choices
 * with the same labels. Keyed by the type unions, so a new type fails to compile until it has a label.
 */
export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

/** Shared with the full forms (`lib/entityConfig`), so every form names a type the same way. */
export const TRANSPORT_TYPE_LABELS = TRANSPORTATION_TYPE_LABELS;
export const STAY_TYPE_LABELS = LODGING_TYPE_LABELS;

export const TRANSPORT_TYPE_OPTIONS: SelectOption<TransportationType>[] = TRANSPORTATION_TYPES.map(
  (value) => ({ value, label: TRANSPORT_TYPE_LABELS[value] })
);

export const STAY_TYPE_OPTIONS: SelectOption<LodgingType>[] = LODGING_TYPES.map((value) => ({
  value,
  label: STAY_TYPE_LABELS[value],
}));

export const EXPENSE_CATEGORY_OPTIONS = EXPENSE_CATEGORIES.map((value) => ({
  value,
  label: EXPENSE_CATEGORY_LABELS[value],
}));

type EntityType = ChronicleBlock['entityType'];

/** What to call an item in a sentence ("Delete stay?"). Never the raw type name. */
export const ITEM_NOUNS: Record<EntityType, string> = {
  activity: 'activity',
  transportation: 'transport',
  lodging: 'stay',
  food: 'meal',
  journal: 'journal entry',
  expense: 'expense',
  custom: 'custom item',
};

/** More specific nouns for a transport, from the voice guide's word list (flight, train, drive). */
const TRANSPORT_NOUNS: Partial<Record<TransportationType, string>> = {
  flight: 'flight',
  train: 'train',
  car: 'drive',
  bus: 'bus ride',
  ferry: 'ferry',
  bicycle: 'bike ride',
  walk: 'walk',
};

export function itemNoun(entityType: EntityType, transportType?: string | null): string {
  if (entityType === 'transportation' && transportType) {
    const specific = TRANSPORT_NOUNS[transportType as TransportationType];
    if (specific) return specific;
  }
  return ITEM_NOUNS[entityType];
}

/**
 * A reader-friendly name for an IANA zone: the picker's own label ("Auckland (UTC+12)") when it has
 * one, otherwise the city part ("America/Port_of_Spain" becomes "Port of Spain").
 */
export function friendlyZoneLabel(zone: string): string {
  const known = getTimezoneOptions().find((option) => option.value === zone);
  if (known) return known.label;
  const city = zone.split('/').pop() ?? zone;
  return city.replace(/_/g, ' ');
}
