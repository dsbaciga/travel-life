import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRENCIES,
  currencyLabel,
  currencyToSave,
  editsForChange,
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
    expect(searchCurrencies('mad')).toEqual(['MAD']);
    expect(searchCurrencies('zzzz')).toEqual([]);
    expect(currencyLabel('mad')).toBe('MAD');
  });

  it('does not invent a code from a word that names a listed currency', () => {
    expect(searchCurrencies('yen')).toEqual(['JPY']);
    expect(searchCurrencies('won')).toEqual(['KRW']);
  });

  it('lists a current choice from outside the built-in list', () => {
    expect(searchCurrencies('', ['EUR', 'MAD']).slice(0, 2)).toEqual(['EUR', 'MAD']);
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

  it('fixes the currency on screen as soon as a cost is typed', () => {
    expect(editsForChange('amount', 40, { currency: 'EUR' })).toEqual({ amount: 40, currency: 'EUR' });
    expect(editsForChange('cost', 40, { currency: 'EUR' })).toEqual({ cost: 40, currency: 'EUR' });
    expect(editsForChange('name', 'Tour', { currency: 'EUR' })).toEqual({ name: 'Tour' });
    expect(editsForChange('cost', 40, { currency: null })).toEqual({ cost: 40 });
    expect(editsForChange('currency', 'USD', { currency: 'EUR' })).toEqual({ currency: 'USD' });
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
