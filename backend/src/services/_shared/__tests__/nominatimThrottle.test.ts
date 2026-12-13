import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { isPublicNominatim, resetNominatimThrottle, waitForNominatimSlot } from '../nominatimThrottle';

describe('nominatimThrottle', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetNominatimThrottle();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('lets the first caller through and spaces the rest one second apart', async () => {
    const times: number[] = [];
    const start = Date.now();
    const calls = [0, 1, 2].map(() => waitForNominatimSlot().then(() => times.push(Date.now() - start)));

    await jest.advanceTimersByTimeAsync(0);
    expect(times).toEqual([0]);
    await jest.advanceTimersByTimeAsync(1000);
    expect(times).toEqual([0, 1000]);
    await jest.advanceTimersByTimeAsync(1000);
    await Promise.all(calls);
    expect(times).toEqual([0, 1000, 2000]);
  });

  it('does not make a caller wait after a quiet spell', async () => {
    await waitForNominatimSlot();
    jest.advanceTimersByTime(5000);
    let done = false;
    void waitForNominatimSlot().then(() => {
      done = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  it('only treats OpenStreetMap hosts as public', () => {
    expect(isPublicNominatim('https://nominatim.openstreetmap.org')).toBe(true);
    expect(isPublicNominatim('http://localhost:8080')).toBe(false);
    expect(isPublicNominatim('https://nominatim.example.com')).toBe(false);
    expect(isPublicNominatim('https://evilopenstreetmap.org')).toBe(false);
    expect(isPublicNominatim('not a url')).toBe(false);
  });
});
