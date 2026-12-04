import { describe, it, expect } from 'vitest';
import { getDayOfTrip } from '../useActiveTrip';
import type { Trip } from '../../types/trip';

const trip = (over: Partial<Trip> = {}): Trip =>
  ({ id: 1, startDate: '2026-03-10T00:00:00.000Z', endDate: '2026-03-12T00:00:00.000Z', timezone: null, ...over }) as Trip;

describe('getDayOfTrip', () => {
  // 2026-03-10T20:00Z is still the 10th in New York but already the 11th in Tokyo.
  const now = new Date('2026-03-10T20:00:00.000Z');

  it('measures today in the given zone, not UTC', () => {
    expect(getDayOfTrip(trip(), now, 'America/New_York')).toBe(1);
    expect(getDayOfTrip(trip(), now, 'Asia/Tokyo')).toBe(2);
  });

  it('uses the trip zone when none is passed', () => {
    expect(getDayOfTrip(trip({ timezone: 'Asia/Tokyo' }), now)).toBe(2);
  });

  it('is null before the trip and after its last day', () => {
    expect(getDayOfTrip(trip(), new Date('2026-03-09T12:00:00.000Z'), 'UTC')).toBeNull();
    expect(getDayOfTrip(trip(), new Date('2026-03-13T12:00:00.000Z'), 'UTC')).toBeNull();
  });

  it('keeps counting for a trip with no end date', () => {
    expect(getDayOfTrip(trip({ endDate: null }), new Date('2026-03-14T12:00:00.000Z'), 'UTC')).toBe(5);
  });
});
