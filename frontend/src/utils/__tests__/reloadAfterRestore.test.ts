/**
 * reloadAfterRestore
 *
 * Test cases:
 * - RAR-001: The in-memory and saved query caches are both empty before the page reloads
 * - RAR-002: The page still reloads when clearing fails
 * - RAR-003: The page still reloads when clearing hangs
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { PersistedClient } from '@tanstack/react-query-persist-client';
import * as persister from '../../lib/queryPersister';
import { getQueryClient } from '../../lib/queryClientSetup';
import { reloadAfterRestore } from '../backupRestore';

const originalLocation = window.location;
const reload = vi.fn();
const idb = persister.createIDBPersister();
const stale: PersistedClient = {
  timestamp: Date.now(),
  buster: '',
  clientState: { mutations: [], queries: [] },
};

beforeEach(() => {
  reload.mockReset();
  vi.stubGlobal('location', { ...originalLocation, reload });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('reloadAfterRestore', () => {
  it('RAR-001: clears both caches before reloading', async () => {
    const client = getQueryClient();
    client.setQueryData(['trips'], ['old trip']);
    await idb.persistClient(stale);
    let atReload: Promise<unknown> | undefined;
    let inMemory: unknown = 'not checked';
    reload.mockImplementation(() => {
      inMemory = client.getQueryData(['trips']);
      atReload = idb.restoreClient() as Promise<unknown>;
    });

    reloadAfterRestore();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 4000 });

    expect(inMemory).toBeUndefined();
    await expect(atReload).resolves.toBeUndefined();
  });

  it('RAR-002: reloads when clearing fails', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(persister, 'clearPersistedCache').mockRejectedValue(new Error('no database'));

    reloadAfterRestore();
    await vi.advanceTimersByTimeAsync(2000);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('RAR-003: reloads when clearing hangs', async () => {
    vi.useFakeTimers();
    vi.spyOn(persister, 'clearPersistedCache').mockReturnValue(new Promise(() => {}));

    reloadAfterRestore();
    await vi.advanceTimersByTimeAsync(2000);
    expect(reload).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(3000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
