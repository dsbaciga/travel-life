import type { ComposerItemType } from '../components/chronicle/TripItemComposerModal';
import type { TransportationType } from '../types/transportation';
import { addDaysToDayKey } from './chronicleBulkMove';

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

function extractTime(text: string): { time?: string; rest: string } {
  // 12-hour format: 7pm, 7:30pm, 10:15 am
  const m12 = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (m12) {
    let hour = Number(m12[1]);
    const min = m12[2] ? Number(m12[2]) : 0;
    const meridiem = m12[3].toLowerCase();
    if (hour >= 1 && hour <= 12 && min >= 0 && min <= 59) {
      if (meridiem === 'pm' && hour !== 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      const time = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      return { time, rest: text.replace(m12[0], ' ') };
    }
  }

  // 24-hour format: 14:30, 09:05 (must have colon so plain numbers aren't matched)
  const m24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    const time = `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
    return { time, rest: text.replace(m24[0], ' ') };
  }

  return { rest: text };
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

/** Compact human-readable preview label for a parsed quick capture. */
export function describeParsedCapture(parsed: ParsedQuickCapture): string {
  if (parsed.kind === 'saved-link') {
    return `Save link: ${parsed.url}`;
  }
  const { prefill } = parsed;
  const parts = [`Log ${TYPE_LABELS[prefill.type]}: "${prefill.title}"`];
  if (prefill.cost !== undefined) {
    parts.push(prefill.currency ? `${prefill.currency} ${prefill.cost}` : `${prefill.cost}`);
  }
  if (prefill.dayNumber !== undefined) {
    parts.push(`Day ${prefill.dayNumber}`);
  } else if (prefill.dayKey) {
    parts.push(prefill.dayKey);
  }
  if (prefill.time) {
    parts.push(prefill.time);
  }
  return parts.join(' · ');
}
