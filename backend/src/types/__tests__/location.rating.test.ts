import { describe, it, expect } from '@jest/globals';
import { createLocationSchema, updateLocationSchema } from '../location.types';

describe('location rating validation', () => {
  it('accepts 1 to 5 on create and update', () => {
    for (const rating of [1, 3, 5]) {
      expect(createLocationSchema.safeParse({ tripId: 1, name: 'A', rating }).success).toBe(true);
      expect(updateLocationSchema.safeParse({ rating }).success).toBe(true);
    }
  });

  it('is optional, and null clears it', () => {
    expect(createLocationSchema.safeParse({ tripId: 1, name: 'A' }).success).toBe(true);
    expect(updateLocationSchema.safeParse({ rating: null }).success).toBe(true);
    expect(updateLocationSchema.safeParse({}).success).toBe(true);
  });

  it('rejects 0, 6, fractions and strings', () => {
    for (const rating of [0, 6, 2.5, -1, '4']) {
      expect(updateLocationSchema.safeParse({ rating }).success).toBe(false);
      expect(createLocationSchema.safeParse({ tripId: 1, name: 'A', rating }).success).toBe(false);
    }
  });
});
