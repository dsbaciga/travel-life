import { AppError } from '../../errors/errors';
import { IMPORT_CURRENCY_CODES, isValidTimezone } from './bulkImportRows';

/**
 * Car rentals found in an imported booking.
 *
 * A rental is two errands at a counter, not a journey between them, so it is imported as two
 * activities (pick up, drop off) instead of one transportation leg with an origin and a
 * destination. The model reads the rental as one object and the split happens here, so the cost
 * can only ever land on one of the two.
 */

/** Marks which half of a rental a pending ACTIVITY is (stored in its `parsedData.rental`). */
export type RentalStage = 'pickup' | 'dropoff';

export function isRentalActivity(data: Record<string, unknown>): boolean {
  return data.rental === 'pickup' || data.rental === 'dropoff';
}

const MAX_NAME = 500;
const MAX_COST = 99_999_999.99; // trip_expenses.amount is Decimal(10, 2)

/** Trimmed text, '' when absent. Models sometimes return a confirmation number as a number. */
function text(raw: unknown): string {
  if (typeof raw === 'number') return String(raw);
  return typeof raw === 'string' ? raw.trim() : '';
}

function zone(raw: unknown): string {
  const value = text(raw);
  return value && isValidTimezone(value) ? value : '';
}

const sameText = (a: string, b: string) => a !== '' && a.toLowerCase() === b.toLowerCase();

/** "rental", "car_rental", "rental car", "car hire", "rent-a-car"; not "bicycle_rental". */
const RENTAL_TYPE = /^(?:(?:car|auto|vehicle)[ _-]?)?(?:rental|hire)(?:[ _-]?(?:car|vehicle))?$|^rent[ _-]?a[ _-]?car$/;

/** Rental companies, and names that say so. Everyday words count only as the whole name. */
const RENTAL_COMPANY =
  /\b(?:hertz|avis|sixt|europcar|alamo|thrifty|goldcar|enterprise|payless|localiza|movida|keddy|firefly)\b|\brent[ -]?a[ -]?car\b|\bcar (?:rental|hire)\b|^(?:national|budget|dollar|ace|fox|advantage)$|^(?:national|budget|dollar|ace|fox|advantage) (?:car|rent)/i;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Hours are compared on the clocks as printed; a time zone apart does not matter against a day. */
function durationMs(start: string, end: string): number | null {
  const ms = Date.parse(end) - Date.parse(start);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * The rental in a TRANSPORTATION entity, for models that file one there despite the prompt. Its
 * type says rental, or it is a "car" trip that no transfer or tour looks like: with a rental
 * company, lasting a day or more, or ending where it started with nothing to show it was a
 * day trip. Null for any other transport.
 */
export function rentalFromTransportation(data: Record<string, unknown>): Record<string, unknown> | null {
  const type = text(data.type).toLowerCase();
  if (!RENTAL_TYPE.test(type)) {
    if (type !== 'car') return null;
    const duration = durationMs(text(data.departureTime), text(data.arrivalTime));
    const isRental =
      RENTAL_COMPANY.test(text(data.carrier)) ||
      (duration === null
        ? sameText(text(data.fromLocationName), text(data.toLocationName))
        : duration >= DAY_MS);
    if (!isRental) return null;
  }
  return {
    company: data.carrier,
    pickupLocationName: data.fromLocationName,
    pickupTime: data.departureTime,
    pickupTimezone: data.startTimezone,
    dropoffLocationName: data.toLocationName,
    dropoffTime: data.arrivalTime,
    dropoffTimezone: data.endTimezone,
    confirmationNumber: data.confirmationNumber,
    cost: data.cost,
    currency: data.currency,
    notes: [text(data.vehicleNumber), text(data.notes)].filter(Boolean).join('\n'),
  };
}

const CURRENCY_CODE = /^[A-Z]{3}$/;
/** Symbols that mean one currency. A bare "$" does not, so it is left for the user to choose. */
const CURRENCY_SYMBOLS: ReadonlyArray<[string, string]> = [['US$', 'USD'], ['€', 'EUR'], ['£', 'GBP']];

/** The one currency a cost text names ("245 EUR", "€245"), or ''. */
function currencyIn(value: string): string {
  const code = (value.match(/[A-Z]{3}/g) ?? []).find((word) => IMPORT_CURRENCY_CODES.has(word));
  return code ?? CURRENCY_SYMBOLS.find(([symbol]) => value.includes(symbol))?.[1] ?? '';
}

/** Longer than any cost; the text comes from a document or a request, so matching it is bounded. */
const MAX_COST_TEXT = 100;

/**
 * The one amount in a text: "245.10", "245,10", "1.245,10", "$1,245.10", "245.10 total". Null when
 * there is none, more than one, a negative one, or one that reads two ways ("1.245").
 */
function amountIn(value: string): number | null {
  if (value.length > MAX_COST_TEXT) return null;
  const numbers = value.match(/\d(?:[.,]?\d|[' \u00a0](?=\d{3}(?!\d))\d)*/g) ?? [];
  if (numbers.length !== 1 || /[-\u2212]\s*(?:[^\d\s]\s*)?\d/.test(value)) return null;
  const digits = numbers[0].replace(/[' \u00a0]/g, '');

  // The last separator is the decimal point when one or two digits follow it.
  const decimal = /^(.*\d)[.,](\d{1,2})$/.exec(digits);
  const whole = decimal ? decimal[1] : digits;
  const grouped = decimal
    ? /^\d+$|^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3})+$/
    : /^\d+$|^\d{1,3}(?:,\d{3})+$|^\d{1,3}(?:\.\d{3}){2,}$/;
  if (!grouped.test(whole)) return null;
  const amount = Number(`${whole.replace(/[.,]/g, '')}.${decimal ? decimal[2] : '0'}`);
  return amount <= MAX_COST ? amount : null;
}

/** A date with an optional time, as the review screen's pickers can show it. */
const READABLE_TIME = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}.*)?$/;

const joinNotes = (...parts: string[]) => parts.filter(Boolean).join('\n');

/**
 * Splits one rental into the `parsedData` of its pick-up and its drop-off activity.
 *
 * Always returns both. A place, time or time zone the booking does not give is an empty string
 * (not left out), so the review screen shows an empty field to fill in. Company and confirmation
 * number go on both; the cost and the booking's notes only on the pick-up. A cost or time that
 * cannot be read is left empty and quoted in the notes, so it never blocks adding the item.
 */
export function splitCarRental(rental: Record<string, unknown>): [Record<string, unknown>, Record<string, unknown>] {
  const company = text(rental.company);
  const reference = text(rental.confirmationNumber);

  const stage = (rentalStage: RentalStage, verb: string, extraNotes: string) => {
    const time = text(rental[`${rentalStage}Time`]);
    const readable = READABLE_TIME.test(time) && !Number.isNaN(Date.parse(time));
    // What the model read but the fields cannot hold is kept in the notes, never dropped.
    const notes = joinNotes(extraNotes, time && !readable ? `Time on the booking: ${time}` : '');
    return {
      rental: rentalStage,
      name: `${verb} rental car${company ? `: ${company}` : ''}`.slice(0, MAX_NAME),
      locationName: text(rental[`${rentalStage}LocationName`]),
      address: text(rental[`${rentalStage}Address`]),
      startTime: readable ? time : '',
      timezone: zone(rental[`${rentalStage}Timezone`]),
      bookingReference: reference,
      ...(notes ? { notes } : {}),
    };
  };

  const costText = text(rental.cost);
  const amount = typeof rental.cost === 'number' && rental.cost >= 0 && rental.cost <= MAX_COST
    ? rental.cost
    : amountIn(costText);
  const currency = text(rental.currency).toUpperCase();
  const pickup = stage(
    'pickup',
    'Pick up',
    joinNotes(text(rental.notes), costText && amount === null ? `Cost on the booking: ${costText}` : '')
  );
  const dropoff = stage('dropoff', 'Drop off', '');

  // One place has one address and time zone, so either half can supply them. Branches often share
  // a name ("Hertz"), so an address or zone that differs means these are two places.
  const differ = (a: string, b: string) => a !== '' && b !== '' && !sameText(a, b);
  if (
    sameText(pickup.locationName, dropoff.locationName) &&
    !differ(pickup.address, dropoff.address) &&
    !differ(pickup.timezone, dropoff.timezone)
  ) {
    pickup.timezone ||= dropoff.timezone;
    dropoff.timezone ||= pickup.timezone;
    pickup.address ||= dropoff.address;
    dropoff.address ||= pickup.address;
  }

  return [
    costText
      ? {
          ...pickup,
          cost: amount === null ? '' : String(Math.round(amount * 100) / 100),
          currency: CURRENCY_CODE.test(currency) ? currency : currencyIn(costText),
        }
      : pickup,
    dropoff,
  ];
}

/**
 * The cost of a reviewed rental, as the user left it. The currency field wins over one typed
 * into the cost ("245 EUR").
 *
 * @returns a null cost when the field is empty
 * @throws AppError 400 when it is not a usable amount
 */
export function parseRentalCost(rawCost: unknown, rawCurrency: unknown): { cost: number | null; currency: string | null } {
  const value = text(rawCost);
  if (!value) return { cost: null, currency: null };
  const cost = amountIn(value);
  if (cost === null) throw new AppError('Enter the cost as a number, like 125.50.', 400);
  const currency = text(rawCurrency).toUpperCase();
  return { cost, currency: (CURRENCY_CODE.test(currency) ? currency : currencyIn(value)) || null };
}
