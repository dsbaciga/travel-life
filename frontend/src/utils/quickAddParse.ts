/**
 * Reads a time, or a time range, out of what someone typed as an item's title, so
 * "Dinner at Sushi Dai at 8pm" can fill the Time field.
 *
 * Deliberately conservative: a time needs a clear marker (a colon, am/pm, or the word "noon"), and a
 * bare number is never a time ("Pier 39", "Route 66", "Gate 12", "7 Eleven", "Studio 54"). When the
 * title holds more than one candidate the result is null rather than a guess. Times are wall-clock
 * strings ("HH:MM"), read in whatever zone the item uses; no zone is involved here.
 */

export interface QuickTime {
  /** Start, "HH:MM" 24-hour. */
  start: string;
  /** End, "HH:MM" 24-hour, when the title held a range. Always after the start on the same day. */
  end: string | null;
  /** The exact text that was read, including a leading "at" or "from" ("at 8pm"). */
  phrase: string;
  /** The title with that phrase taken out and the spacing tidied. Empty only when `allowEmptyTitle` was set. */
  title: string;
  /**
   * For a colon time with no am/pm and nothing in the title to settle it ("Tour 8:30"), the reading
   * twelve hours later, so the caller can offer the switch. Null when the time is clear.
   */
  alternate: { start: string; end: string | null } | null;
}

interface Candidate {
  index: number;
  length: number;
  start: string;
  end: string | null;
  /** The same reading moved twelve hours on, when "8:30" could as well be evening. */
  pm?: { start: string; end: string | null };
}

const MERIDIEM = String.raw`(?:[ap]\.?m\.?)`;
// A clock reading: "8:30", "8:30pm", "8pm", "8 pm". `hour` and `min` and `mer` are captured per use.
const CLOCK_BOUNDARY_BEFORE = String.raw`(?<![\w:.\/$#@-])`;
const CLOCK_BOUNDARY_AFTER = String.raw`(?![\w:\/]|\.\d)`;
const PREFIX = String.raw`(?:(?:\bat|\bfrom|\bbetween|\baround|@)\s*)`;
const SEPARATOR = String.raw`(?:\s*(?:-|\u2013|\u2014)\s*|\s+(?:to|until|till|and)\s+)`;

/** Hour, optional minutes, optional am/pm, as three capture groups. */
const clock = (n: string) =>
  String.raw`(?<h${n}>\d{1,2})(?::(?<m${n}>\d{2}))?\s?(?<p${n}>${MERIDIEM})?`;

const RANGE_RE = new RegExp(
  `${CLOCK_BOUNDARY_BEFORE}(?<prefix>${PREFIX})?${clock('1')}${SEPARATOR}${clock('2')}${CLOCK_BOUNDARY_AFTER}`,
  'gi'
);
const SINGLE_RE = new RegExp(
  `${CLOCK_BOUNDARY_BEFORE}(?<prefix>${PREFIX})?${clock('1')}${CLOCK_BOUNDARY_AFTER}`,
  'gi'
);
const WORD_RE = /(?<![\w])(?<prefix>(?:at|@|around)\s*)(?<word>noon|midnight)(?![\w])/gi;

const pad = (n: number) => String(n).padStart(2, '0');

function meridiemOf(value: string | undefined): 'am' | 'pm' | null {
  if (!value) return null;
  return value.toLowerCase().startsWith('a') ? 'am' : 'pm';
}

/** Hour (0-23) for a 12-hour clock reading, or null when the reading is not a real time. */
function to24(hour: number, mer: 'am' | 'pm'): number | null {
  if (hour < 1 || hour > 12) return null;
  return (hour % 12) + (mer === 'pm' ? 12 : 0);
}

function validMinute(value: string | undefined): number | null {
  if (value === undefined) return 0;
  const minute = Number(value);
  return minute >= 0 && minute <= 59 ? minute : null;
}

interface Reading {
  hour: number;
  minute: number;
  mer: 'am' | 'pm' | null;
  /** Whether it carried a colon or am/pm, and so can stand as a time by itself. */
  marked: boolean;
}

function readClock(h: string, m: string | undefined, p: string | undefined): Reading | null {
  const minute = validMinute(m);
  if (minute === null) return null;
  const mer = meridiemOf(p);
  const marked = m !== undefined || mer !== null;
  const raw = Number(h);
  if (mer) {
    const hour = to24(raw, mer);
    return hour === null ? null : { hour, minute, mer, marked };
  }
  if (raw < 0 || raw > 23) return null;
  return { hour: raw, minute, mer: null, marked };
}

const minutesOf = (r: { hour: number; minute: number }) => r.hour * 60 + r.minute;
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** A range: the start may be bare only when the end is marked and the wording makes it clear. */
function resolveRange(
  a: Reading,
  b: Reading,
  rawStartHour: number,
  rawEndHour: number,
  hasPrefix: boolean,
  tightHyphen: boolean
): { start: number; end: number } | null {
  // "9-5": nothing marks either side. Never a time.
  if (!a.marked && !b.marked) return null;
  // A bare start needs a stated "from/at" or a tight "9-11am" shape.
  if (!a.marked && !(hasPrefix || tightHyphen)) return null;

  let start = a;
  let end = b;

  if (!a.marked && b.mer) {
    // "9-11am" / "11-1pm": the bare start borrows the end's am/pm, flipping when that runs backwards.
    const borrowed = to24(rawStartHour, b.mer);
    if (borrowed === null) return null;
    start = { ...a, hour: borrowed, mer: b.mer };
    if (minutesOf(start) >= minutesOf(end)) {
      const flipped = to24(rawStartHour, b.mer === 'pm' ? 'am' : 'pm');
      if (flipped === null) return null;
      start = { ...a, hour: flipped, mer: b.mer === 'pm' ? 'am' : 'pm' };
    }
  } else if (a.mer && !b.mer) {
    // "10am-12" or "10am-1:30": the end follows the start's am/pm, moving to the afternoon when needed.
    const sameHalf = to24(rawEndHour, a.mer);
    if (sameHalf === null) return null;
    end = { ...b, hour: sameHalf, mer: a.mer };
    if (minutesOf(end) <= minutesOf(start) && a.mer === 'am') {
      const flipped = to24(rawEndHour, 'pm');
      if (flipped === null) return null;
      end = { ...b, hour: flipped, mer: 'pm' };
    }
  } else if (a.marked && !a.mer && !b.marked) {
    // "10:30-12": 24-hour style, the end is the hour as written (afternoon when it would run backwards).
    if (minutesOf(end) <= minutesOf(start) && rawEndHour < 12) end = { ...b, hour: rawEndHour + 12 };
  } else if (!a.mer && b.mer && a.marked) {
    // "10:30-12pm": the start follows the end's am/pm unless that runs backwards.
    const borrowed = to24(rawStartHour, b.mer);
    if (borrowed !== null && borrowed * 60 + a.minute < minutesOf(end)) start = { ...a, hour: borrowed };
  }

  const startMin = minutesOf(start);
  const endMin = minutesOf(end);
  // A range that does not finish after it starts (or crosses midnight) is not read at all.
  if (endMin <= startMin) return null;
  return { start: startMin, end: endMin };
}

/** An hour written 1 to 11 with no leading zero ("8:30"); "08:30" is plainly 24-hour. */
function isShiftableHour(raw: string): boolean {
  const hour = Number(raw);
  return !raw.startsWith('0') && hour >= 1 && hour <= 11;
}

const EVENING_WORDS = /\b(?:dinner|supper|drinks|cocktails|nightcap|evening|tonight|sunset)\b/i;
const MORNING_WORDS = /\b(?:breakfast|brunch|morning)\b/i;
const LUNCH_WORD = /\blunch\b/i;

function candidatesFor(text: string): Candidate[] {
  const found: Candidate[] = [];
  const taken: Array<[number, number]> = [];
  const overlaps = (from: number, to: number) => taken.some(([a, b]) => from < b && to > a);

  for (const match of text.matchAll(RANGE_RE)) {
    const g = match.groups;
    if (!g) continue;
    const a = readClock(g.h1, g.m1, g.p1);
    const b = readClock(g.h2, g.m2, g.p2);
    const index = match.index ?? 0;
    const span: [number, number] = [index, index + match[0].length];
    // A range that reads wrongly (it ends before it starts, or is not a time) poisons the title:
    // reading just its first half would leave the rest behind in the title.
    const reject = () => {
      found.push({ index, length: match[0].length, start: '', end: null });
      taken.push(span);
    };
    if (!a || !b) {
      if (a?.marked || b?.marked) reject();
      continue;
    }
    const tightHyphen = /^\d{1,2}(?::\d{2})?\s?[-\u2013]\s?\d/.test(match[0].slice(g.prefix?.length ?? 0));
    const resolved = resolveRange(a, b, Number(g.h1), Number(g.h2), Boolean(g.prefix), tightHyphen);
    if (!resolved) {
      if (a.marked || b.marked) reject();
      continue;
    }
    // "7:30-9:30" with no am/pm and no leading zero could be evening: remember that reading too.
    const shiftable =
      !a.mer && !b.mer && g.m1 !== undefined && isShiftableHour(g.h1) && resolved.end + 720 < 24 * 60;
    found.push({
      index,
      length: match[0].length,
      start: hhmm(resolved.start),
      end: hhmm(resolved.end),
      ...(shiftable ? { pm: { start: hhmm(resolved.start + 720), end: hhmm(resolved.end + 720) } } : {}),
    });
    taken.push([index, index + match[0].length]);
  }

  for (const match of text.matchAll(SINGLE_RE)) {
    const g = match.groups;
    if (!g) continue;
    const index = match.index ?? 0;
    if (overlaps(index, index + match[0].length)) continue;
    const reading = readClock(g.h1, g.m1, g.p1);
    // A bare number ("Gate 12") is never a time, even after "at": it has no am/pm to settle it.
    if (!reading || !reading.marked) continue;
    const shiftable = !g.p1 && g.m1 !== undefined && isShiftableHour(g.h1);
    found.push({
      index,
      length: match[0].length,
      start: hhmm(minutesOf(reading)),
      end: null,
      ...(shiftable ? { pm: { start: hhmm(minutesOf(reading) + 720), end: null } } : {}),
    });
    taken.push([index, index + match[0].length]);
  }

  for (const match of text.matchAll(WORD_RE)) {
    const index = match.index ?? 0;
    if (overlaps(index, index + match[0].length)) continue;
    const word = match.groups?.word.toLowerCase();
    found.push({ index, length: match[0].length, start: word === 'noon' ? '12:00' : '00:00', end: null });
  }

  return found.sort((x, y) => x.index - y.index);
}

/** Trims the joiners a removed time leaves at the edges and in the middle of a title. */
function tidy(text: string): string {
  return text
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,;:)])/g, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/^[\s,;:\-\u2013\u2014@(]+/, '')
    .replace(/(?:\s+(?:at|from|around|between|for|on|by))*[\s,;:\-\u2013\u2014@(]*$/i, '')
    .trim();
}

/**
 * The time in a title, or null when there is none, when it is unclear (several different times), or
 * when taking it out would leave nothing to name the item (unless `allowEmptyTitle`, for a caller
 * that has its own title to fall back on, such as quick capture).
 */
export function parseQuickTime(
  input: string,
  options: { allowEmptyTitle?: boolean } = {}
): QuickTime | null {
  const text = input ?? '';
  if (!text.trim()) return null;
  const candidates = candidatesFor(text);
  if (candidates.length !== 1 || !candidates[0].start) return null;
  const [hit] = candidates;
  const phrase = text.slice(hit.index, hit.index + hit.length).trim();
  const title = tidy(`${text.slice(0, hit.index)} ${text.slice(hit.index + hit.length)}`);
  if (!title && !options.allowEmptyTitle) return null;
  let { start, end } = hit;
  let alternate: { start: string; end: string | null } | null = null;
  if (hit.pm && !MORNING_WORDS.test(text)) {
    const hour = Number(start.slice(0, 2));
    if (EVENING_WORDS.test(text) || (LUNCH_WORD.test(text) && hour >= 1 && hour <= 4)) {
      // The wording says afternoon or evening, so "Dinner at 8:30" is 8:30 PM.
      ({ start, end } = hit.pm);
    } else {
      // Nothing settles it: keep the reading as written and offer the evening one.
      alternate = hit.pm;
    }
  }
  return { start, end, phrase, title, alternate };
}

/** "20:00" as a clock reading in the reader's own style ("8:00 PM", or "20:00" where 24-hour is used). */
export function formatClockLabel(value: string): string {
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return value;
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Adds minutes to an "HH:MM" time. Null when the result would pass midnight. */
export function addMinutesToClock(value: string, minutes: number): string | null {
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const total = h * 60 + m + minutes;
  if (total <= h * 60 + m || total >= 24 * 60) return null;
  return hhmm(total);
}
