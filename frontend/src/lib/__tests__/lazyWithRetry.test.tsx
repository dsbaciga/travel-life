/**
 * lazyWithRetry
 *
 * Test cases:
 * - LWR-001: A chunk that keeps failing reloads once only, across page loads, while another loads
 * - LWR-002: A success clears only its own chunk's flag
 * - LWR-003: With reload off, the import is retried and the page is never reloaded
 * - LWR-004: Without sessionStorage the page is never reloaded
 * - LWR-005: An error that is not a chunk load error never reloads
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadWithRetry } from '../lazyWithRetry';

const chunkError = () => new TypeError('Failed to fetch dynamically imported module: /a.js');

const originalStorage = window.sessionStorage;
const originalLocation = window.location;
const reload = vi.fn();
let stored: Map<string, string>;

function setStorage(value: unknown) {
  Object.defineProperty(window, 'sessionStorage', { value, writable: true, configurable: true });
}

beforeEach(() => {
  reload.mockReset();
  stored = new Map();
  setStorage({
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal('location', { ...originalLocation, reload });
});

afterEach(() => {
  vi.unstubAllGlobals();
  setStorage(originalStorage);
});

describe('loadWithRetry', () => {
  it('LWR-001: a persistently failing chunk reloads once while another succeeds', async () => {
    for (let pageLoad = 0; pageLoad < 3; pageLoad++) {
      await expect(loadWithRetry('A', () => Promise.reject(chunkError()))).rejects.toThrow();
      await loadWithRetry('B', () => Promise.resolve('b'));
    }
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('LWR-002: success clears only its own flag', async () => {
    stored.set('travel_life_chunk_reload:A', '1');
    stored.set('travel_life_chunk_reload:B', '1');
    await loadWithRetry('B', () => Promise.resolve('b'));
    expect([...stored.keys()]).toEqual(['travel_life_chunk_reload:A']);
  });

  it('LWR-003: with reload off it retries the import and never reloads', async () => {
    const importFn = vi.fn().mockRejectedValueOnce(chunkError()).mockResolvedValue('ok');
    await expect(loadWithRetry('A', importFn, { reload: false })).resolves.toBe('ok');
    expect(importFn).toHaveBeenCalledTimes(2);

    await expect(
      loadWithRetry('A', () => Promise.reject(chunkError()), { reload: false })
    ).rejects.toThrow();
    expect(reload).not.toHaveBeenCalled();
    expect(stored.size).toBe(0);
  });

  it('LWR-004: never reloads when sessionStorage is unavailable', async () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    setStorage({ getItem: blocked, setItem: blocked, removeItem: blocked });
    await expect(loadWithRetry('A', () => Promise.reject(chunkError()))).rejects.toThrow();
    await expect(loadWithRetry('B', () => Promise.resolve('b'))).resolves.toBe('b');
    expect(reload).not.toHaveBeenCalled();
  });

  it('LWR-005: an ordinary error does not reload', async () => {
    await expect(loadWithRetry('A', () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(reload).not.toHaveBeenCalled();
  });
});
