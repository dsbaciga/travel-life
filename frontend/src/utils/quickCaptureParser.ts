import type { ComposerItemType } from '../components/chronicle/TripItemComposerModal';
import type { TransportationType } from '../types/transportation';
import { addDaysToDayKey } from './chronicleBulkMove';
import { formatClockLabel, parseQuickTime } from './quickAddParse';

export interface QuickCapturePrefill {
  type: ComposerItemType;
  title: string;
  cost?: number;
  currency?: string;
  dayKey?: string;
  dayNumber?: number;
  time?: string;
  transportType?: TransportationType;
  notes?: string;
}

export type ParsedQuickCapture =
  | {
      kind: 'saved-link';
      url: string;
      notes?: string;
    }
  | {
      kind: 'item';
      prefill: QuickCapturePrefill;
    };

const SYMBOL_TO_CURRENCY: Record<string, string> = {
  '$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₩': 'KRW',
};

const ISO_CURRENCIES = new Set([
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'CAD',
  'AUD',
  'CHF',
  'KRW',
  'MXN',
  'THB',
  'SGD',
  'NZD',
  'SEK',
  'NOK',
  'DKK',
  'HKD',
  'TWD',
]);

const FOOD_KEYWORDS = [
  'ramen',
  'sushi',
  'dinner',
  'lunch',
  'breakfast',
  'brunch',
  'coffee',
  'cafe',
  'café',
  'espresso',
  'latte',
  'pizza',
  'burger',
  'tacos',
  'bento',
  'noodles',
  'pho',
  'tapas',
  'gelato',
  'bakery',
  'pastry',
  'restaurant',
  'izakaya',
  'bar',
  'drinks',
  'beer',
  'wine',
  'meal',
  'snack',
  'dessert',
  'curry',
  'steak',
  'seafood',
];

const TRANSPORT_KEYWORDS: Array<{ regex: RegExp; transportType: TransportationType }> = [
  { regex: /\b(flight|fly|flying)\b/i, transportType: 'flight' },
  { regex: /\b(train|shinkansen|rail|eurostar|tgv|subway|metro)\b/i, transportType: 'train' },
  { regex: /\b(ferry|boat)\b/i, transportType: 'ferry' },
  { regex: /\b(bus|coach)\b/i, transportType: 'bus' },
  { regex: /\b(taxi|uber|lyft|drive|driving|rental car)\b/i, transportType: 'car' },
];

const FLIGHT_CODE_REGEX = /\b([A-Z]{2})\s?(\d{1,4})\b/;

/**
 * The time in the text, read by the same reader the trip composer uses for titles, so "Dinner 8:30"
 * is 20:30, "Breakfast 8:30" is 08:30, and flight codes, gate numbers and prices are never a time.
 * `rest` is the text with the time phrase taken out.
 */
function extractTime(text: string): { time?: string; rest: string } {
  const read = parseQuickTime(text, { allowEmptyTitle: true });
  return read ? { time: read.start, rest: read.title } : { rest: text };
}

function extractRelativeDay(
  text: string,
  todayKey: string
): { dayKey?: string; dayNumber?: number; rest: string } {
  const dayNumMatch = text.match(/\bday\s*(\d{1,3})\b/i);
  if (dayNumMatch) {
    const n = Number(dayNumMatch[1]);
    if (n >= 1) {
      return { dayNumber: n, rest: text.replace(dayNumMatch[0], ' ') };
    }
  }

  if (/\btoday\b/i.test(text)) {
    return { dayKey: todayKey, rest: text.replace(/\btoday\b/i, ' ') };
  }

  if (/\btomorrow\b/i.test(text)) {
    return { dayKey: addDaysToDayKey(todayKey, 1), rest: text.replace(/\btomorrow\b/i, ' ') };
  }

  return { rest: text };
}

function extractMoney(
  text: string,
  defaultCurrency?: string
): { cost?: number; currency?: string; rest: string } {
  // Symbol prefix: ¥1400, $24.50, €18, £9.99
  const symMatch = text.match(/([$€£¥₩])\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)/);
  if (symMatch) {
    const amount = Number(symMatch[2].replace(/,/g, ''));
    if (Number.isFinite(amount) && amount > 0) {
      return {
        cost: amount,
        currency: SYMBOL_TO_CURRENCY[symMatch[1]] ?? defaultCurrency,
        rest: text.replace(symMatch[0], ' '),
      };
    }
  }

  // ISO code suffix or prefix: "1400 JPY", "USD 45.50"
  const isoAfter = text.match(/\b(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*([A-Z]{3})\b/i);
  if (isoAfter && ISO_CURRENCIES.has(isoAfter[2].toUpperCase())) {
    const amount = Number(isoAfter[1].replace(/,/g, ''));
    if (Number.isFinite(amount) && amount > 0) {
      return {
        cost: amount,
        currency: isoAfter[2].toUpperCase(),
        rest: text.replace(isoAfter[0], ' '),
      };
    }
  }

  const isoBefore = text.match(/\b([A-Z]{3})\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\b/i);
  if (isoBefore && ISO_CURRENCIES.has(isoBefore[1].toUpperCase())) {
    const amount = Number(isoBefore[2].replace(/,/g, ''));
    if (Number.isFinite(amount) && amount > 0) {
      return {
        cost: amount,
        currency: isoBefore[1].toUpperCase(),
        rest: text.replace(isoBefore[0], ' '),
      };
    }
  }

  return { rest: text };
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\s+(?:at|on|for)\s*$/i, '')
    .replace(/^\s*(?:at|on|for)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Offline-first natural-language quick-capture parser.
 *
 * Returns `null` for plain search queries (e.g. "kyoto", "day 3", "hotel") so normal
 * ⌘K search stays uncluttered, and returns a structured capture whenever strong intent
 * is detected (URL, currency/amount, flight number, or transport keyword + context).
 */
export function parseQuickCapture(
  input: string,
  context: { todayKey: string; defaultCurrency?: string }
): ParsedQuickCapture | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. URL capture
  const urlMatch = trimmed.match(/^(https?:\/\/\S+)(?:\s+(.+))?$/i);
  if (urlMatch) {
    return {
      kind: 'saved-link',
      url: urlMatch[1],
      notes: urlMatch[2]?.trim() || undefined,
    };
  }

  // 2. Extract structured tokens
  const { cost, currency, rest: afterMoney } = extractMoney(trimmed, context.defaultCurrency);
  const { time, rest: afterTime } = extractTime(afterMoney);
  const { dayKey, dayNumber, rest: afterDay } = extractRelativeDay(afterTime, context.todayKey);

  // 3. Flight code or explicit transport keyword
  const flightMatch = trimmed.match(FLIGHT_CODE_REGEX);
  const transportKeyword = TRANSPORT_KEYWORDS.find((k) => k.regex.test(trimmed));

  if (flightMatch && !cost) {
    const title = cleanTitle(afterDay) || `${flightMatch[1]} ${flightMatch[2]}`;
    return {
      kind: 'item',
      prefill: {
        type: 'transportation',
        transportType: 'flight',
        title,
        dayKey,
        dayNumber,
        time,
      },
    };
  }

  if (transportKeyword && (time || dayKey || dayNumber || cost !== undefined)) {
    const title = cleanTitle(afterDay) || trimmed;
    return {
      kind: 'item',
      prefill: {
        type: 'transportation',
        transportType: transportKeyword.transportType,
        title,
        cost,
        currency,
        dayKey,
        dayNumber,
        time,
      },
    };
  }

  // 4. Money -> Meal (if food keyword) or Expense
  if (cost !== undefined) {
    const lower = trimmed.toLowerCase();
    const isFood = FOOD_KEYWORDS.some((kw) => lower.includes(kw));
    const title = cleanTitle(afterDay) || (isFood ? 'Meal' : 'Expense');
    return {
      kind: 'item',
      prefill: {
        type: isFood ? 'food' : 'expense',
        title,
        cost,
        currency,
        dayKey,
        dayNumber,
        time,
      },
    };
  }

  // 5. Explicit time + non-empty title -> Activity (or Meal if food keyword)
  if (time) {
    const title = cleanTitle(afterDay);
    if (title.length >= 2) {
      const lower = title.toLowerCase();
      const isFood = FOOD_KEYWORDS.some((kw) => lower.includes(kw));
      return {
        kind: 'item',
        prefill: {
          type: isFood ? 'food' : 'activity',
          title,
          dayKey,
          dayNumber,
          time,
        },
      };
    }
  }

  return null;
}

/** True when a query wasn't matched locally but looks like a natural-language phrase worth sending to the configured LLM. */
export function isLlmQuickCaptureCandidate(input: string): boolean {
  const words = input.trim().split(/\s+/).filter(Boolean);
  return words.length >= 3 && input.trim().length >= 10;
}

const TYPE_LABELS: Record<ComposerItemType, string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Meal',
  expense: 'Expense',
  journal: 'Journal',
  custom: 'Custom',
};

/** A meal with a time and no price yet is a plan, not a log: the composer opens it as a reservation. */
export function isTimedMealPlan(item: { type: ComposerItemType; time?: string; cost?: number }): boolean {
  return item.type === 'food' && Boolean(item.time) && item.cost === undefined;
}

/** Compact human-readable preview label for a parsed quick capture. */
export function describeParsedCapture(parsed: ParsedQuickCapture): string {
  if (parsed.kind === 'saved-link') {
    return `Save link: ${parsed.url}`;
  }
  const { prefill } = parsed;
  const verb = isTimedMealPlan(prefill) ? 'Add reservation' : `Log ${TYPE_LABELS[prefill.type]}`;
  const parts = [`${verb}: "${prefill.title}"`];
  if (prefill.cost !== undefined) {
    parts.push(prefill.currency ? `${prefill.currency} ${prefill.cost}` : `${prefill.cost}`);
  }
  if (prefill.dayNumber !== undefined) {
    parts.push(`Day ${prefill.dayNumber}`);
  } else if (prefill.dayKey) {
    parts.push(prefill.dayKey);
  }
  if (prefill.time) {
    parts.push(formatClockLabel(prefill.time));
  }
  return parts.join(' · ');
}

/**
 * A capture for a user who hides costs (Settings, Account): an expense becomes an activity and the
 * amount is not used. What they typed is kept in the notes, so the amount is not silently lost.
 */
export function withoutCost(prefill: QuickCapturePrefill, typedText: string): QuickCapturePrefill {
  if (prefill.cost === undefined && prefill.type !== 'expense') return prefill;
  const typed = typedText.trim();
  const wasExpense = prefill.type === 'expense';
  const kept: QuickCapturePrefill = {
    ...prefill,
    type: wasExpense ? 'activity' : prefill.type,
    // "Expense" is only the parser's stand-in for text with nothing but an amount in it.
    title: wasExpense && prefill.title === TYPE_LABELS.expense ? typed : prefill.title,
    notes: [prefill.notes, typed].filter(Boolean).join('\n\n'),
  };
  delete kept.cost;
  delete kept.currency;
  // A priced meal was eaten. Without its price a time would make it a reservation (isTimedMealPlan),
  // and a logged meal has no time to lose.
  if (kept.type === 'food') delete kept.time;
  return kept;
}
