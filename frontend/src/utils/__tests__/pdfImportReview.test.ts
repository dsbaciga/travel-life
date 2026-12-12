import { describe, it, expect } from 'vitest';
import { pickDefaultTripId, summariseAccept, validateNewTrip, describeEntity } from '../pdfImportReview';

describe('pickDefaultTripId', () => {
  it('returns the trip most items matched', () => {
    expect(pickDefaultTripId([{ matchedTripId: 3 }, { matchedTripId: 4 }, { matchedTripId: 4 }])).toBe(4);
  });
  it('returns undefined when nothing matched', () => {
    expect(pickDefaultTripId([{ matchedTripId: null }, { matchedTripId: null }])).toBeUndefined();
    expect(pickDefaultTripId([])).toBeUndefined();
  });
});

describe('validateNewTrip', () => {
  const ok = { title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' };
  it('accepts a complete draft, and a one-day trip', () => {
    expect(validateNewTrip(ok)).toBeNull();
    expect(validateNewTrip({ ...ok, endDate: ok.startDate })).toBeNull();
  });
  it('asks for a title, dates, and an end after the start', () => {
    expect(validateNewTrip({ ...ok, title: '  ' })).toMatch(/title/i);
    expect(validateNewTrip({ ...ok, startDate: '' })).toMatch(/dates/i);
    expect(validateNewTrip({ ...ok, endDate: '2027-03-01' })).toMatch(/end before/i);
  });
});

describe('summariseAccept', () => {
  const base = { tripId: 1, tripCreated: false, results: [] };
  it('names the trip and the count', () => {
    expect(summariseAccept({ ...base, accepted: 2, failed: 0 }, 'Lisbon')).toBe('Added 2 bookings to Lisbon.');
    expect(summariseAccept({ ...base, accepted: 1, failed: 0 })).toBe('Added 1 booking.');
  });
  it('mentions partial failure and total failure', () => {
    expect(summariseAccept({ ...base, accepted: 1, failed: 2 }, 'X')).toContain('2 could not be added');
    expect(summariseAccept({ ...base, accepted: 0, failed: 1, tripId: null })).toMatch(/Nothing was added/);
  });
});

describe('describeEntity', () => {
  it('prefers the name, then carrier and route', () => {
    expect(describeEntity({ name: 'Hotel Lisboa' })).toBe('Hotel Lisboa');
    expect(describeEntity({ carrier: 'TAP', fromLocationName: 'JFK', toLocationName: 'LIS' })).toBe('TAP, JFK → LIS');
    expect(describeEntity({})).toBeNull();
  });
});
