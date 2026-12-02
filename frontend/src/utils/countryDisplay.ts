import { getCountryFacts } from '../constants/countryFacts';

/** The flag emoji for an ISO 3166-1 alpha-2 code, or '' when the code is not two letters. */
export function countryFlagEmoji(code: string | null | undefined): string {
  const upper = code?.trim().toUpperCase();
  if (!upper || !/^[A-Z]{2}$/.test(upper)) return '';
  const base = 0x1f1e6 - 'A'.charCodeAt(0);
  return String.fromCodePoint(...[...upper].map((ch) => base + ch.charCodeAt(0)));
}

/** The country's name for an alpha-2 code: the dataset's name, else the browser's, else the code. */
export function countryNameFromCode(code: string | null | undefined): string {
  const upper = code?.trim().toUpperCase();
  if (!upper) return '';
  const known = getCountryFacts(upper)?.name;
  if (known) return known;
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(upper) ?? upper;
  } catch {
    return upper;
  }
}
