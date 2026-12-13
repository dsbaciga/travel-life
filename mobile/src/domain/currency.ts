/**
 * Which currency a cost starts in, and the list the currency picker offers. Pure.
 */
import type { TripDto } from '@travel-life/shared';

export interface Currency {
  code: string;
  name: string;
}

/**
 * The currencies the server can convert. **Keep in step with** the web app's
 * `frontend/src/constants/currencies.ts`. Any other three-letter code can still be used; it just
 * is not converted into the trip's totals.
 */
export const CURRENCIES: readonly Currency[] = [
  { code: 'AUD', name: 'Australian Dollar' },
  { code: 'BGN', name: 'Bulgarian Lev' },
  { code: 'BRL', name: 'Brazilian Real' },
  { code: 'CAD', name: 'Canadian Dollar' },
  { code: 'CHF', name: 'Swiss Franc' },
  { code: 'CNY', name: 'Chinese Yuan' },
  { code: 'CZK', name: 'Czech Koruna' },
  { code: 'DKK', name: 'Danish Krone' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British Pound' },
  { code: 'HKD', name: 'Hong Kong Dollar' },
  { code: 'HUF', name: 'Hungarian Forint' },
  { code: 'IDR', name: 'Indonesian Rupiah' },
  { code: 'ILS', name: 'Israeli Shekel' },
  { code: 'INR', name: 'Indian Rupee' },
  { code: 'ISK', name: 'Icelandic Krona' },
  { code: 'JPY', name: 'Japanese Yen' },
  { code: 'KRW', name: 'South Korean Won' },
  { code: 'MXN', name: 'Mexican Peso' },
  { code: 'MYR', name: 'Malaysian Ringgit' },
  { code: 'NOK', name: 'Norwegian Krone' },
  { code: 'NZD', name: 'New Zealand Dollar' },
  { code: 'PHP', name: 'Philippine Peso' },
  { code: 'PLN', name: 'Polish Zloty' },
  { code: 'RON', name: 'Romanian Leu' },
  { code: 'SEK', name: 'Swedish Krona' },
  { code: 'SGD', name: 'Singapore Dollar' },
  { code: 'THB', name: 'Thai Baht' },
  { code: 'TRY', name: 'Turkish Lira' },
  { code: 'USD', name: 'US Dollar' },
  { code: 'ZAR', name: 'South African Rand' },
];

const CODE = /^[A-Z]{3}$/;

const normalize = (code: string | null | undefined): string | null => {
  const upper = code?.trim().toUpperCase() ?? '';
  return CODE.test(upper) ? upper : null;
};

type TripCurrencies = Pick<TripDto, 'defaultCurrency' | 'budgetCurrency'> | null | undefined;

/**
 * The currencies this trip is likely to use, most likely first and without repeats: the trip's own,
 * the one its budget is in, then the user's home currency. The server reads receipts in this order too.
 */
export function likelyCurrencies(trip: TripCurrencies, homeCurrency: string | null | undefined): string[] {
  const codes = [trip?.defaultCurrency, trip?.budgetCurrency, homeCurrency].map(normalize);
  return [...new Set(codes.filter((code): code is string => code !== null))];
}

/** "EUR · Euro", or the bare code for one outside the list. */
export function currencyLabel(code: string): string {
  const known = CURRENCIES.find((currency) => currency.code === code.toUpperCase());
  return known ? `${known.code} · ${known.name}` : code.toUpperCase();
}

/**
 * The picker's rows for a search: the likely currencies first, then the rest. A three-letter code
 * that is not in the list is offered as itself, so a dirham or a dong can still be recorded.
 */
export function searchCurrencies(query: string, likely: readonly string[] = []): string[] {
  const text = query.trim().toLowerCase();
  const codes = [...new Set([...likely, ...CURRENCIES.map((currency) => currency.code)])];
  if (!text) return codes;
  const matches = codes.filter((code) => currencyLabel(code).toLowerCase().includes(text));
  const typed = normalize(query);
  return typed && !codes.includes(typed) ? [...matches, typed] : matches;
}

type Values = Readonly<Record<string, unknown>>;

const hasNoCost = (values: Values): boolean => values.cost === null || values.cost === undefined;

/**
 * Form values with a currency to start from, for a cost that is about to be entered: a new expense,
 * or any item with no cost yet. A currency that is already there is kept, and so is an expense
 * saved without one.
 */
export function withStartingCurrency<T extends Values>(
  values: T,
  options: { isNew: boolean; isExpense: boolean; currency: string | undefined }
): T {
  const entering = options.isExpense ? options.isNew : hasNoCost(values);
  if (!entering || values.currency || !options.currency) return values;
  return { ...values, currency: options.currency };
}

/** An item saved with no cost keeps the currency it had: the one the form suggested means nothing alone. */
export function currencyToSave(submitted: Values, isExpense: boolean, stored: unknown): unknown {
  return !isExpense && hasNoCost(submitted) ? (stored ?? null) : submitted.currency;
}
