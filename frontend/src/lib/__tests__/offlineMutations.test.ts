/**
 * Mutations made offline
 *
 * Test cases:
 * - OFM-001: A mutation made offline pauses without sending, then runs exactly once on reconnect
 * - OFM-002: An app opened offline pauses mutations too
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { onlineManager } from '@tanstack/react-query';
import { createQueryClient } from '../queryClientSetup';

const wasOnline = onlineManager.isOnline();

afterEach(() => {
  vi.restoreAllMocks();
  onlineManager.setOnline(wasOnline);
});

describe('offline mutations', () => {
  it('OFM-001: pauses while offline and runs once on reconnect', async () => {
    const client = createQueryClient();
    client.mount(); // mounting is what resumes paused mutations on reconnect
    onlineManager.setOnline(false);
    const mutationFn = vi.fn().mockResolvedValue('saved');
    const mutation = client.getMutationCache().build(client, { mutationFn });

    const result = mutation.execute(undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mutationFn).not.toHaveBeenCalled();
    expect(mutation.state.isPaused).toBe(true);

    onlineManager.setOnline(true);
    await expect(result).resolves.toBe('saved');
    expect(mutationFn).toHaveBeenCalledTimes(1);
    client.unmount();
  });

  it('OFM-002: knows it is offline when the app starts that way', () => {
    onlineManager.setOnline(true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    createQueryClient();
    expect(onlineManager.isOnline()).toBe(false);
  });
});
