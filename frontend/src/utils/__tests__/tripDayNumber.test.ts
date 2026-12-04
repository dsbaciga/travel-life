import { describe, it, expect } from 'vitest';
import {
  createTripDayResolver,
  getTripDayInfo,
  tripDayAddLabel,
  tripDayCountLabel,
  tripDayLabel,
  tripDayShortLabel,
} from '../tripDayNumber';

// Trip: Dec 4 to Dec 11 (8 days). A flight the evening before adds Dec 3 to the Chronicle's list.
const start = '2026-12-04';
const end = '2026-12-11';
const listed = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-11', '2026-12-12'];

describe('trip day numbering', () => {
  it('numbers days from the trip start, not from the first listed day', () => {
    const info = getTripDayInfo('2026-12-04', start, end, listed);
    expect(info).toMatchObject({ position: 'in-trip', number: 1, total: 8 });
    expect(tripDayCountLabel(info)).toBe('Day 1 of 8');
    expect(tripDayAddLabel(info)).toBe('Add to Day 1');
    expect(getTripDayInfo('2026-12-11', start, end, listed).number).toBe(8);
  });

  it('labels days outside the trip instead of numbering them', () => {
    const before = getTripDayInfo('2026-12-03', start, end, listed);
    expect(before).toMatchObject({ position: 'before', number: null, total: null });
    expect(tripDayLabel(before)).toBe('Before the trip');
    expect(tripDayCountLabel(before)).toBe('Before the trip');
    expect(tripDayAddLabel(before)).toBe('Add to Dec 3');

    const after = getTripDayInfo('2026-12-12', start, end, listed);
    expect(tripDayLabel(after)).toBe('After the trip');
    expect(tripDayShortLabel(after)).toBe('Dec 12');
  });

  it('treats a trip with a start but no end as a one-day trip', () => {
    expect(getTripDayInfo('2026-12-04', start, null, listed)).toMatchObject({ number: 1, total: 1 });
    expect(getTripDayInfo('2026-12-05', start, null, listed).position).toBe('after');
  });

  it('falls back to the index in the listed days when the trip has no start date', () => {
    const resolve = createTripDayResolver(null, null, ['2026-12-03', '2026-12-05']);
    expect(resolve('2026-12-05')).toMatchObject({ position: 'in-trip', number: 2, total: 2 });
    expect(tripDayLabel(resolve('2026-12-09'))).toBe('Dec 9, 2026');
  });

  it('agrees between the resolver and the one-off helper', () => {
    const resolve = createTripDayResolver(start, end, listed);
    for (const day of listed) expect(resolve(day)).toEqual(getTripDayInfo(day, start, end, listed));
  });

  it('ignores a time on the stored trip dates', () => {
    expect(getTripDayInfo('2026-12-05', '2026-12-04T00:00:00.000Z', '2026-12-11T00:00:00.000Z').number).toBe(2);
  });
});
