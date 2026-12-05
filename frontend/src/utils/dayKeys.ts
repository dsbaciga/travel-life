/**
 * The day key for a date-only value.
 *
 * A trip's dates are date-only values, so the key comes from their YYYY-MM-DD parts and never from a
 * Date built in the device zone. It uses the same "Fri, Nov 13, 2026" shape that
 * `getDateStringInTimezone` produces for real timestamps, so both meet in one map.
 */

const DAY_KEY_FORMAT: Intl.DateTimeFormatOptions = {
  timeZone: 'UTC',
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

/** UTC noon of a date-only string, or null when it has no YYYY-MM-DD prefix. */
function noonUtc(dateOnly: string): number | null {
  const match = dateOnly.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
}

/** The day key for a date-only value ("2026-11-13" or an ISO string for that date). */
export function dayKeyForDateOnly(dateOnly: string): string | null {
  const ms = noonUtc(dateOnly);
  if (ms === null) return null;
  return new Intl.DateTimeFormat('en-US', DAY_KEY_FORMAT).format(new Date(ms));
}
