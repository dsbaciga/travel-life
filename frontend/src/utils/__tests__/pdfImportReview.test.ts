import { describe, it, expect } from 'vitest';
import { pickDefaultTripId, summariseAccept, validateNewTrip, describeEntity, formatBookingWhen, describeBookingWhen, reviewFields, reviewFieldLabel, splitDateTime, joinDateTime } from '../pdfImportReview';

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

describe('formatBookingWhen', () => {
  it('formats the wall clock as written, without a timezone', () => {
    expect(formatBookingWhen('2027-04-10T21:30:00', '2027-04-11T09:25:00')).toBe('Apr 10, 2027, 9:30 PM to Apr 11, 9:25 AM');
    expect(formatBookingWhen('2027-04-10T21:30:00Z')).toBe('Apr 10, 2027, 9:30 PM');
    expect(formatBookingWhen('2027-04-12T00:05:00')).toBe('Apr 12, 2027, 12:05 AM');
    expect(formatBookingWhen('2027-04-12T12:00:00')).toBe('Apr 12, 2027, 12:00 PM');
  });

  it('formats dates and ranges across a year', () => {
    expect(formatBookingWhen('2027-04-11', '2027-04-15')).toBe('Apr 11 to Apr 15, 2027');
    expect(formatBookingWhen('2027-12-30', '2028-01-02')).toBe('Dec 30, 2027 to Jan 2, 2028');
    expect(formatBookingWhen('2027-04-12T10:00:00', '2027-04-12T11:30:00')).toBe('Apr 12, 2027, 10:00 AM to 11:30 AM');
  });

  it('says so when the start is missing or unreadable, and drops an unreadable end', () => {
    expect(formatBookingWhen(undefined)).toBe('No date found');
    expect(formatBookingWhen('next Tuesday')).toBe('No date found');
    expect(formatBookingWhen('2027-13-40')).toBe('No date found');
    expect(formatBookingWhen('2027-04-11', 'later')).toBe('Apr 11, 2027');
  });
});

describe('describeBookingWhen', () => {
  it('adds the confirmation number or booking reference', () => {
    expect(describeBookingWhen('ACTIVITY', { startTime: '2027-04-12T10:00:00', bookingReference: 'ZZ1' })).toBe(
      'Apr 12, 2027, 10:00 AM · Confirmation ZZ1'
    );
    expect(describeBookingWhen('TRANSPORTATION', { departureTime: '2027-04-10T21:30:00', arrivalTime: '2027-04-11T09:25:00', confirmationNumber: 'TPX9QK' })).toBe(
      'Apr 10, 2027, 9:30 PM to Apr 11, 9:25 AM · Confirmation TPX9QK'
    );
  });

  it('has no line for a place', () => {
    expect(describeBookingWhen('LOCATION', { name: 'Cafe' })).toBeNull();
  });
});

describe('splitDateTime and joinDateTime', () => {
  it('round-trips a time, a bare date and nothing', () => {
    expect(splitDateTime('2027-05-18T10:00:00')).toEqual({ date: '2027-05-18', time: '10:00' });
    expect(splitDateTime('2027-05-18')).toEqual({ date: '2027-05-18', time: '' });
    expect(splitDateTime('soon')).toEqual({ date: '', time: '' });
    expect(joinDateTime('2027-05-18', '10:00')).toBe('2027-05-18T10:00');
    expect(joinDateTime('2027-05-18', '')).toBe('2027-05-18');
    expect(joinDateTime('', '10:00')).toBe('');
  });
});

describe('reviewFields', () => {
  const dropoff = { rental: 'dropoff', name: 'Drop off rental car', locationName: '', startTime: '', timezone: '' };

  it('shows the empty details of a rental so they can be filled in', () => {
    expect(reviewFields('ACTIVITY', dropoff, true)).toEqual(['name', 'locationName', 'startTime', 'timezone']);
    expect(reviewFieldLabel('locationName', dropoff)).toBe('Place');
  });

  it('shows the cost of a rental unless costs are hidden', () => {
    const pickup = { ...dropoff, rental: 'pickup', cost: '245.10', currency: 'USD' };
    expect(reviewFields('ACTIVITY', pickup, true)).toEqual(expect.arrayContaining(['cost', 'currency']));
    expect(reviewFields('ACTIVITY', pickup, false)).not.toContain('cost');
    expect(reviewFields('ACTIVITY', pickup, false)).not.toContain('currency');
  });

  it('leaves an ordinary activity as it was', () => {
    const tour = { name: 'Tour', startTime: '2027-04-12', timezone: 'Europe/Lisbon', cost: 5 };
    expect(reviewFields('ACTIVITY', tour, true)).toEqual(['name', 'startTime']);
    expect(reviewFieldLabel('startTime', tour)).toBe('start Time');
  });
});
