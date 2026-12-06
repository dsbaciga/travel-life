import { describe, it, expect } from '@jest/globals';
import { isMediaRequest } from '../rateLimit';

describe('isMediaRequest', () => {
  const get = (originalUrl: string) => isMediaRequest({ method: 'GET', originalUrl });

  it('matches proxied Immich image bytes', () => {
    expect(get('/api/immich/assets/715dc028-6caa/thumbnail')).toBe(true);
    expect(get('/api/immich/assets/715dc028-6caa/original')).toBe(true);
    expect(get('/api/immich/assets/715dc028-6caa/thumbnail?size=preview')).toBe(true);
  });

  it('leaves every other request to the general limiter', () => {
    expect(get('/api/immich/assets')).toBe(false);
    expect(get('/api/immich/assets/715dc028-6caa')).toBe(false);
    expect(get('/api/immich/assets/715dc028-6caa/urls')).toBe(false);
    expect(get('/api/immich/assets/a/b/thumbnail')).toBe(false);
    expect(get('/api/trips/69/cities')).toBe(false);
    expect(isMediaRequest({ method: 'POST', originalUrl: '/api/immich/assets/x/thumbnail' })).toBe(false);
  });
});
