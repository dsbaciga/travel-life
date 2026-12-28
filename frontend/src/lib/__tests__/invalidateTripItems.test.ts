import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { invalidateTripItems } from '../invalidateTripItems';

describe('invalidateTripItems', () => {
  it('marks every item query for the trip stale and leaves other trips alone', async () => {
    const qc = new QueryClient();
    const keys: unknown[][] = [
      ['trip', 7],
      ['activities', 7],
      ['transportation', 7],
      ['lodging', 7],
      ['journal', 7],
      ['customItems', 7],
      ['budget-summary', 7],
      ['deadlines', 'trip', 7],
      ['tripValidation', 7],
      ['trip-validation-status', 7],
    ];
    for (const key of keys) qc.setQueryData(key, []);
    qc.setQueryData(['activities', 8], []);
    qc.setQueryData(['trips'], []);

    await invalidateTripItems(qc, 7);

    for (const key of keys) {
      expect(qc.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(true);
    }
    expect(qc.getQueryState(['activities', 8])?.isInvalidated).toBe(false);
    expect(qc.getQueryState(['trips'])?.isInvalidated).toBe(false);
  });
});
