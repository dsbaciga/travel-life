/**
 * Safe URL helper tests
 *
 * Test cases:
 * - SURL-001: Allows http, https, mailto, and tel URLs and trims surrounding whitespace
 * - SURL-002: Rejects javascript, data, vbscript, file, and other non-allowlisted protocols
 * - SURL-003: Rejects empty, nullish, whitespace-only, and control-character-obfuscated URLs
 * - SURL-004: Rejects malformed URLs and preserves safe relative paths
 */
import { describe, it, expect } from 'vitest';
import { safeHref } from '../safeUrl';

describe('safeHref', () => {
  it('SURL-001: allows http, https, mailto, and tel URLs and trims whitespace', () => {
    expect(safeHref('https://example.com/path?a=1#frag')).toBe('https://example.com/path?a=1#frag');
    expect(safeHref('http://example.com')).toBe('http://example.com');
    expect(safeHref('  https://example.com/booking  ')).toBe('https://example.com/booking');
    expect(safeHref('HTTPS://EXAMPLE.COM/Case')).toBe('HTTPS://EXAMPLE.COM/Case');
    expect(safeHref('mailto:traveler@example.com')).toBe('mailto:traveler@example.com');
    expect(safeHref('tel:+1-555-123-4567')).toBe('tel:+1-555-123-4567');
  });

  it('SURL-002: rejects dangerous or disallowed protocols', () => {
    expect(safeHref('javascript:alert(1)')).toBeUndefined();
    expect(safeHref('JAVASCRIPT:alert(1)')).toBeUndefined();
    expect(safeHref('  javascript:void(0)  ')).toBeUndefined();
    expect(safeHref('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(safeHref('vbscript:msgbox(1)')).toBeUndefined();
    expect(safeHref('file:///etc/passwd')).toBeUndefined();
    expect(safeHref('ftp://example.com/file.zip')).toBeUndefined();
    expect(safeHref('blob:https://example.com/1234')).toBeUndefined();
  });

  it('SURL-003: rejects nullish, empty, whitespace-only, and control-character URLs', () => {
    expect(safeHref(null)).toBeUndefined();
    expect(safeHref(undefined)).toBeUndefined();
    expect(safeHref('')).toBeUndefined();
    expect(safeHref('   \t\n  ')).toBeUndefined();
    expect(safeHref('java\tscript:alert(1)')).toBeUndefined();
    expect(safeHref('java\nscript:alert(1)')).toBeUndefined();
    expect(safeHref('java\rscript:alert(1)')).toBeUndefined();
    expect(safeHref('\u0000javascript:alert(1)')).toBeUndefined();
    expect(safeHref('https://example.com/\u0007bad')).toBeUndefined();
    expect(safeHref('https://example.com/\u007fbad')).toBeUndefined();
  });

  it('SURL-004: rejects malformed URLs and allows safe relative paths', () => {
    expect(safeHref('http://[invalid')).toBeUndefined();
    expect(safeHref('https://:80')).toBeUndefined();
    expect(safeHref('/trips/42')).toBe('/trips/42');
  });
});
