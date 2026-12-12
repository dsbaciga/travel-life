/**
 * Bulk assign of saved links
 *
 * - SLB-001: Every link gets its own update; failures do not stop the rest
 * - SLB-002: The toast says how many moved and how many are left
 */
import { describe, it, expect, vi } from 'vitest';
import { assignLinksToTrip, describeBulkAssign } from '../savedLinkBulk';

describe('assignLinksToTrip', () => {
  it('reports partial failure without stopping (SLB-001)', async () => {
    const update = vi.fn(async (id: number) => {
      if (id === 3 || id === 7) throw new Error('nope');
    });
    const outcome = await assignLinksToTrip([1, 2, 3, 4, 5, 6, 7], 9, update);
    expect(update).toHaveBeenCalledTimes(7);
    expect(update).toHaveBeenCalledWith(1, { tripId: 9 });
    expect(outcome.succeeded).toEqual([1, 2, 4, 5, 6]);
    expect(outcome.failed).toEqual([3, 7]);
  });
});

describe('describeBulkAssign (SLB-002)', () => {
  it('covers all, some and none', () => {
    expect(describeBulkAssign({ succeeded: [1, 2], failed: [] }, 'Lisbon')).toBe('Moved 2 links to Lisbon');
    expect(describeBulkAssign({ succeeded: [1], failed: [] }, 'Lisbon')).toBe('Moved 1 link to Lisbon');
    expect(describeBulkAssign({ succeeded: [1], failed: [2, 3] }, 'Lisbon')).toMatch(/Moved 1 of 3 links to Lisbon. 2 couldn't/);
    expect(describeBulkAssign({ succeeded: [], failed: [2, 3] }, 'Lisbon')).toMatch(/any of the 2 links/);
  });
});
