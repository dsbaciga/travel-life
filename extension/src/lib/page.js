// @ts-check
import { MESSAGES } from './errors.js';

export const MAX_URL_LENGTH = 2048;
export const MAX_TITLE_LENGTH = 1000;

/**
 * Whether an address can be sent to Travel Life.
 * @param {string | undefined} url
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function checkUrl(url) {
  let parsed;
  try {
    parsed = new URL(url ?? '');
  } catch {
    return { ok: false, message: MESSAGES.unsupported_page };
  }
  const isWeb = parsed.protocol === 'http:' || parsed.protocol === 'https:';
  const isWebStore =
    parsed.hostname === 'chromewebstore.google.com' ||
    (parsed.hostname === 'chrome.google.com' && parsed.pathname.startsWith('/webstore'));
  if (!isWeb || isWebStore) return { ok: false, message: MESSAGES.unsupported_page };
  if (parsed.href.length > MAX_URL_LENGTH) {
    return { ok: false, message: "This page's address is too long to save." };
  }
  return { ok: true };
}

/** @param {string} url */
export function hostOf(url) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** @param {string | undefined} title */
export function clipTitle(title) {
  const trimmed = title?.trim().slice(0, MAX_TITLE_LENGTH);
  return trimmed || undefined;
}
