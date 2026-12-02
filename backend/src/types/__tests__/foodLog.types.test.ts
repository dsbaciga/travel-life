/**
 * Food log Zod schemas - the meal's calendar day
 *
 * Test cases:
 * - FLT-001: Create accepts a YYYY-MM-DD day, null, or no day at all
 * - FLT-002: An ISO timestamp is reduced to its date part
 * - FLT-003: Impossible or malformed dates are rejected
 * - FLT-004: Update accepts null (clear), a day, or omission
 */
import { describe, it, expect } from '@jest/globals';
import { createFoodLogEntrySchema, updateFoodLogEntrySchema } from '../foodLog.types';

const base = { restaurantName: 'Trattoria', dish: 'Carbonara', rating: 5 };

describe('food log date validation', () => {
  it('FLT-001: create accepts a day, null, or none', () => {
    expect(createFoodLogEntrySchema.parse({ ...base, date: '2026-11-29' }).date).toBe('2026-11-29');
    expect(createFoodLogEntrySchema.parse({ ...base, date: null }).date).toBeNull();
    expect(createFoodLogEntrySchema.parse(base).date).toBeUndefined();
  });

  it('FLT-002: reduces a timestamp to its date', () => {
    expect(createFoodLogEntrySchema.parse({ ...base, date: '2026-11-29T00:00:00.000Z' }).date).toBe('2026-11-29');
  });

  it('FLT-003: rejects malformed and impossible dates', () => {
    for (const date of ['29/11/2026', 'tomorrow', '2026-13-40', '2026-02-31', '']) {
      expect(createFoodLogEntrySchema.safeParse({ ...base, date }).success).toBe(false);
    }
  });

  it('FLT-004: update accepts null, a day, or omission', () => {
    expect(updateFoodLogEntrySchema.parse({ date: null }).date).toBeNull();
    expect(updateFoodLogEntrySchema.parse({ date: '2026-12-01' }).date).toBe('2026-12-01');
    expect('date' in updateFoodLogEntrySchema.parse({ rating: 3 })).toBe(false);
  });
});
