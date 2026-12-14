import { describe, it, expect } from '@jest/globals';
import { parseAcceptLanguage } from '../acceptLanguage';

describe('parseAcceptLanguage', () => {
  it('accepts a browser header and returns its first language', () => {
    expect(parseAcceptLanguage('en-US,en;q=0.9, fr;q=0.8')).toEqual({
      header: 'en-US,en;q=0.9,fr;q=0.8',
      languageCode: 'en-US',
    });
  });

  it('skips a leading wildcard when picking the language code', () => {
    expect(parseAcceptLanguage('*,de;q=0.5')?.languageCode).toBe('de');
    expect(parseAcceptLanguage('*')?.languageCode).toBeNull();
  });

  it('drops anything that is not a plain list of language ranges', () => {
    expect(parseAcceptLanguage(undefined)).toBeNull();
    expect(parseAcceptLanguage('')).toBeNull();
    expect(parseAcceptLanguage('en\r\nX-Evil: 1')).toBeNull();
    expect(parseAcceptLanguage('en;q=7')).toBeNull();
    expect(parseAcceptLanguage('<script>')).toBeNull();
    expect(parseAcceptLanguage('en,'.repeat(11) + 'fr')).toBeNull();
    expect(parseAcceptLanguage('a'.repeat(300))).toBeNull();
    expect(parseAcceptLanguage(['en'])).toBeNull();
  });
});
