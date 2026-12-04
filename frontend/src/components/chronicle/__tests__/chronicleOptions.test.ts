import { describe, it, expect } from 'vitest';
import { TRANSPORTATION_TYPES } from '../../../types/transportation';
import { LODGING_TYPES } from '../../../types/lodging';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from '../../../types/expense';
import {
  EXPENSE_CATEGORY_OPTIONS,
  ITEM_NOUNS,
  STAY_TYPE_OPTIONS,
  TRANSPORT_TYPE_OPTIONS,
  friendlyZoneLabel,
  itemNoun,
} from '../chronicleOptions';

describe('shared option lists', () => {
  it('offer every transport type, including bicycle', () => {
    expect(TRANSPORT_TYPE_OPTIONS.map((option) => option.value)).toEqual([...TRANSPORTATION_TYPES]);
    expect(TRANSPORT_TYPE_OPTIONS.find((option) => option.value === 'bicycle')?.label).toBe('Bicycle');
  });

  it('offer every stay type with a readable label', () => {
    expect(STAY_TYPE_OPTIONS.map((option) => option.value)).toEqual([...LODGING_TYPES]);
    const labels = STAY_TYPE_OPTIONS.map((option) => option.label);
    expect(labels).toEqual(
      expect.arrayContaining(['Vacation rental', 'Motel', 'Bed and breakfast', 'Friends or family'])
    );
    expect(labels.some((label) => label.includes('_'))).toBe(false);
  });

  it('use the expense category constant for values and labels', () => {
    expect(EXPENSE_CATEGORY_OPTIONS.map((option) => option.value)).toEqual([...EXPENSE_CATEGORIES]);
    expect(EXPENSE_CATEGORY_OPTIONS.find((option) => option.value === 'food')?.label).toBe(
      EXPENSE_CATEGORY_LABELS.food
    );
  });
});

describe('itemNoun', () => {
  it('names every kind of item in plain words', () => {
    expect(ITEM_NOUNS).toEqual({
      activity: 'activity',
      transportation: 'transport',
      lodging: 'stay',
      food: 'meal',
      journal: 'journal entry',
      expense: 'expense',
      custom: 'custom item',
    });
  });

  it('never produces the raw type names that read badly in a sentence', () => {
    const nouns = Object.values(ITEM_NOUNS);
    expect(nouns).not.toContain('custom');
    expect(nouns).not.toContain('food');
    expect(nouns).not.toContain('journal');
    expect(nouns).not.toContain('lodging');
  });

  it('uses the specific word for a transport when the type is known', () => {
    expect(itemNoun('transportation', 'flight')).toBe('flight');
    expect(itemNoun('transportation', 'car')).toBe('drive');
    expect(itemNoun('transportation', 'other')).toBe('transport');
    expect(itemNoun('transportation')).toBe('transport');
    expect(itemNoun('lodging', 'flight')).toBe('stay');
  });
});

describe('friendlyZoneLabel', () => {
  it('never shows an underscore or a bare IANA id', () => {
    expect(friendlyZoneLabel('America/Port_of_Spain')).toBe('Port of Spain');
    expect(friendlyZoneLabel('Europe/Rome')).not.toContain('/');
  });
});
