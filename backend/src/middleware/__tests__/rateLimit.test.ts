import { describe, it, expect } from '@jest/globals';
import { isMediaRequest } from '../rateLimit';

describe('isMediaRequest', () => {
  const get = (originalUrl: string) => isMediaRequest({ method: 'GET', originalUrl });

  it('matches proxied Immich, Google Map tiles, and Google Photos preview bytes', () => {
    expect(get('/api/immich/assets/715dc028-6caa/thumbnail')).toBe(true);
    expect(get('/api/immich/assets/715dc028-6caa/original')).toBe(true);
    expect(get('/api/immich/assets/715dc028-6caa/thumbnail?size=preview')).toBe(true);
    expect(get('/api/google-maps/tiles/roadmap/dark/10/512/340')).toBe(true);
    expect(get('/api/google-photos/picker/preview?baseUrl=https%3A%2F%2Flh3.googleusercontent.com%2Fx')).toBe(true);
  });

  it('leaves every other request to the general limiter', () => {
    expect(get('/api/immich/assets')).toBe(false);
    expect(get('/api/immich/assets/715dc028-6caa')).toBe(false);
    expect(get('/api/immich/assets/715dc028-6caa/urls')).toBe(false);
    expect(get('/api/immich/assets/a/b/thumbnail')).toBe(false);
    expect(get('/api/google-maps/tiles/roadmap/dark/a/b/c')).toBe(false);
    expect(get('/api/google-maps/settings')).toBe(false);
    expect(get('/api/trips/69/cities')).toBe(false);
    expect(isMediaRequest({ method: 'POST', originalUrl: '/api/immich/assets/x/thumbnail' })).toBe(false);
    expect(isMediaRequest({ method: 'POST', originalUrl: '/api/google-maps/tiles/roadmap/dark/1/0/0' })).toBe(false);
  });
});
