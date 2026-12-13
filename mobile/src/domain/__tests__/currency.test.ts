import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRENCIES,
  currencyLabel,
  currencyToSave,
  likelyCurrencies,
  searchCurrencies,
  withStartingCurrency,
} from '../currency';

describe('likelyCurrencies', () => {
  it("puts the trip's currency first, then its budget's, then home, without repeats", () => {
    expect(likelyCurrencies({ defaultCurrency: 'EUR', budgetCurrency: 'USD' }, 'GBP')).toEqual(['EUR', 'USD', 'GBP']);
    expect(likelyCurrencies({ defaultCurrency: 'eur', budgetCurrency: 'EUR' }, 'EUR')).toEqual(['EUR']);
  });

  it('copes with a trip synced before it could have a currency, and with nothing set', () => {
    expect(likelyCurrencies({ budgetCurrency: 'JPY' }, null)).toEqual(['JPY']);
    expect(likelyCurrencies(undefined, undefined)).toEqual([]);
  });
});

describe('searchCurrencies', () => {
  it('lists the likely ones first and each only once', () => {
    const codes = searchCurrencies('', ['EUR', 'USD']);
    expect(codes.slice(0, 2)).toEqual(['EUR', 'USD']);
    expect(codes).toHaveLength(CURRENCIES.length);
  });

  it('finds by code or name', () => {
    expect(searchCurrencies('gbp')).toEqual(['GBP']);
    expect(searchCurrencies('franc')).toEqual(['CHF']);
  });

  it('offers a three-letter code that is not in the list', () => {
    expect(searchCurrencies('mad')).toContain('MAD');
    expect(searchCurrencies('zzzz')).toEqual([]);
    expect(currencyLabel('mad')).toBe('MAD');
  });
});

describe('starting and saving a currency', () => {
  const start = { isNew: true, isExpense: false, currency: 'EUR' };

  it('starts a cost in the given currency and keeps one that is already there', () => {
    expect(withStartingCurrency({ name: 'Tour' }, start)).toEqual({ name: 'Tour', currency: 'EUR' });
    expect(withStartingCurrency({ currency: 'USD' }, start)).toEqual({ currency: 'USD' });
    expect(withStartingCurrency({ cost: 12, currency: null }, { ...start, isNew: false })).toEqual({ cost: 12, currency: null });
  });

  it('starts a new expense, but never relabels a saved one', () => {
    expect(withStartingCurrency({ amount: 0 }, { ...start, isExpense: true })).toMatchObject({ currency: 'EUR' });
    expect(withStartingCurrency({ amount: 5, currency: null }, { ...start, isExpense: true, isNew: false })).toEqual({
      amount: 5,
      currency: null,
    });
  });

  it('does not store the suggestion on an item with no cost', () => {
    expect(currencyToSave({ cost: null, currency: 'EUR' }, false, undefined)).toBeNull();
    expect(currencyToSave({ currency: 'EUR' }, false, 'USD')).toBe('USD');
    expect(currencyToSave({ cost: 10, currency: 'EUR' }, false, 'USD')).toBe('EUR');
    expect(currencyToSave({ amount: 10, currency: 'CHF' }, true, undefined)).toBe('CHF');
  });
});

describe('CURRENCIES', () => {
  it('matches the web app list', () => {
    const web = readFileSync(resolve(__dirname, '../../../../frontend/src/constants/currencies.ts'), 'utf8');
    const codes = [...web.matchAll(/code: "([A-Z]{3})"/g)].map((match) => match[1]);
    expect(CURRENCIES.map((currency) => currency.code)).toEqual(codes);
  });
});
