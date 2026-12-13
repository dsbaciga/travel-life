/**
 * Validates the browser's Accept-Language header before it is forwarded to a third-party
 * geocoder (Nominatim's Accept-Language header, Google's `languageCode`). The value is
 * user-controlled, so anything that is not a plain list of language ranges is dropped.
 */

const MAX_HEADER_LENGTH = 200;
const MAX_ENTRIES = 10;
const ENTRY_PATTERN = /^(?:\*|[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8}){0,3})(?:;q=(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?))?$/;

export interface ParsedAcceptLanguage {
  /** The header, normalised (no spaces), safe to send as `Accept-Language`. */
  header: string;
  /** The first concrete tag, e.g. `en-US`, safe to send as Google's `languageCode`. */
  languageCode: string | null;
}

/** Returns the validated header and its primary language tag, or null when absent or malformed. */
export function parseAcceptLanguage(raw: unknown): ParsedAcceptLanguage | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > MAX_HEADER_LENGTH) return null;

  const entries = value.split(',').map((entry) => entry.replace(/\s+/g, ''));
  if (entries.length > MAX_ENTRIES) return null;
  if (!entries.every((entry) => ENTRY_PATTERN.test(entry))) return null;

  const first = entries.map((entry) => entry.split(';')[0]).find((tag) => tag !== '*');
  return { header: entries.join(','), languageCode: first ?? null };
}
