const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Sanitize a user-supplied URL before assigning it to an `<a href>` attribute.
 *
 * Trims surrounding whitespace, rejects ASCII control characters (preventing
 * `java\tscript:` scheme-smuggling), and allows only `http:`, `https:`,
 * `mailto:`, and `tel:` URLs.
 *
 * @param url - Raw URL string from user input or server data
 * @returns The trimmed safe URL, or `undefined` if empty, malformed, or disallowed
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || hasControlChars(trimmed)) return undefined;

  try {
    const origin =
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin !== 'null'
        ? window.location.origin
        : 'https://localhost';
    const parsed = new URL(trimmed, origin);
    return ALLOWED_PROTOCOLS.has(parsed.protocol) ? trimmed : undefined;
  } catch {
    return undefined;
  }
}
