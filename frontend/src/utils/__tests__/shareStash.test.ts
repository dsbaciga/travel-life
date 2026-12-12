/**
 * PWA share target limits
 *
 * - SHS-001: Only supported, non-empty, size-capped files are kept
 * - SHS-002: Text fields are capped; a non-http url is dropped
 * - SHS-003: A share with nothing usable gives an error code
 * - SHS-004: Stash ids are validated and old stashes expire
 */
import { describe, it, expect } from 'vitest';
import {
  SHARE_MAX_FILES,
  SHARE_MAX_FILE_BYTES,
  SHARE_MAX_TEXT,
  SHARE_TTL_MS,
  describeShareError,
  isStashExpired,
  isValidShareId,
  sanitizeShare,
} from '../shareStash';

const f = (name: string, type: string, size = 1000) => ({ name, type, size });

describe('sanitizeShare', () => {
  it('keeps supported files only (SHS-001)', () => {
    const r = sanitizeShare({ files: [f('a.pdf', 'application/pdf'), f('a.exe', 'application/x-msdownload'), f('b.jpg', 'image/jpeg')] });
    expect(r.keep).toEqual([0, 2]);
    expect(r.error).toBeUndefined();
  });
  it('drops oversize and empty files and caps the count', () => {
    const many = Array.from({ length: 8 }, (_, i) => f(`p${i}.pdf`, 'application/pdf'));
    expect(sanitizeShare({ files: many }).keep).toHaveLength(SHARE_MAX_FILES);
    const r = sanitizeShare({ files: [f('big.pdf', 'application/pdf', SHARE_MAX_FILE_BYTES + 1)] });
    expect(r.error).toBe('too-large');
    expect(sanitizeShare({ files: [f('z.pdf', 'application/pdf', 0)], text: 'hi' }).keep).toEqual([]);
  });
  it('caps text and drops a non-http url (SHS-002)', () => {
    const r = sanitizeShare({ text: 'a'.repeat(SHARE_MAX_TEXT + 50), url: 'javascript:alert(1)', files: [] });
    expect(r.text).toHaveLength(SHARE_MAX_TEXT);
    expect(r.url).toBe('');
    expect(sanitizeShare({ url: 'https://x.test/a', files: [] }).url).toBe('https://x.test/a');
  });
  it('reports why nothing is usable (SHS-003)', () => {
    expect(sanitizeShare({ files: [] }).error).toBe('nothing');
    expect(sanitizeShare({ files: [f('a.zip', 'application/zip')] }).error).toBe('unsupported');
    expect(describeShareError('too-large')).toMatch(/25 MB/);
  });
});

describe('stash identity and expiry (SHS-004)', () => {
  it('accepts uuids only', () => {
    expect(isValidShareId('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
    expect(isValidShareId('../../x')).toBe(false);
    expect(isValidShareId(null)).toBe(false);
  });
  it('expires after the TTL', () => {
    const now = 1_000_000_000;
    expect(isStashExpired({ createdAt: now - 1000 }, now)).toBe(false);
    expect(isStashExpired({ createdAt: now - SHARE_TTL_MS - 1 }, now)).toBe(true);
    expect(isStashExpired({ createdAt: Number.NaN }, now)).toBe(true);
  });
});
