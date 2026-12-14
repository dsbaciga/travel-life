import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import {
  NOMINATIM_MAX_WAIT_MS,
  NOMINATIM_MAX_WAITING_PER_USER,
  NominatimBusyError,
  isPublicNominatim,
  resetNominatimThrottle,
  waitForNominatimSlot,
} from '../nominatimThrottle';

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

  it('refuses without booking when the slot is further away than the maximum wait', async () => {
    const start = Date.now();
    await waitForNominatimSlot(); // takes the slot at t=0, next at 1000
    await expect(waitForNominatimSlot({ maxWaitMs: 500 })).rejects.toBeInstanceOf(NominatimBusyError);

    // The refusal booked nothing: the next caller still gets the slot at t=1000.
    let at = -1;
    void waitForNominatimSlot().then(() => {
      at = Date.now() - start;
    });
    await jest.advanceTimersByTimeAsync(1000);
    expect(at).toBe(1000);
  });

  it('never waits longer than the default maximum, whatever the caller asks for', async () => {
    for (let i = 0; i <= NOMINATIM_MAX_WAIT_MS / 1000; i++) void waitForNominatimSlot();
    await expect(waitForNominatimSlot({ maxWaitMs: 60_000 })).rejects.toBeInstanceOf(NominatimBusyError);
  });

  it('lets one user hold only a few waiting slots, and frees them as they fire', async () => {
    await waitForNominatimSlot({ userId: 1 });
    const mine = Array.from({ length: NOMINATIM_MAX_WAITING_PER_USER }, () => waitForNominatimSlot({ userId: 1 }));
    await expect(waitForNominatimSlot({ userId: 1 })).rejects.toBeInstanceOf(NominatimBusyError);
    // Another user is not blocked by it.
    const other = waitForNominatimSlot({ userId: 2 });

    await jest.advanceTimersByTimeAsync(10_000);
    await Promise.all([...mine, other]);
    await expect(waitForNominatimSlot({ userId: 1 })).resolves.toBeUndefined();
  });

  it('only treats OpenStreetMap hosts as public', () => {
    expect(isPublicNominatim('https://nominatim.openstreetmap.org')).toBe(true);
    expect(isPublicNominatim('http://localhost:8080')).toBe(false);
    expect(isPublicNominatim('https://nominatim.example.com')).toBe(false);
    expect(isPublicNominatim('https://evilopenstreetmap.org')).toBe(false);
    expect(isPublicNominatim('not a url')).toBe(false);
  });
});
