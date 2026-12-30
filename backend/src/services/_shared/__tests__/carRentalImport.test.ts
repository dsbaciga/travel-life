/**
 * Car rentals in an imported booking become a pick-up and a drop-off activity.
 *
 * Test cases:
 * - RENT-001: one-way rental: each half keeps its own place, time and time zone
 * - RENT-002: same-place rental: the halves share address and time zone
 * - RENT-003: the cost and the notes are only on the pick-up
 * - RENT-004: missing details are empty text, and both halves still exist
 * - RENT-005: a rental filed as transport is recognised; other transport is not
 * - RENT-006: cost parsing
 * - RENT-007, 008: an unreadable cost moves to the notes; a currency inside the cost is kept
 * - RENT-009: an unreadable time moves to the notes
 * - RENT-010: two branches with one name stay apart
 */
import { parseRentalCost, rentalFromTransportation, splitCarRental } from '../carRentalImport';

const rental = {
  company: 'Hertz',
  pickupLocationName: 'Hertz LAX',
  pickupAddress: '9000 Airport Blvd, Los Angeles, CA',
  pickupTime: '2027-05-15T12:30:00',
  pickupTimezone: 'America/Los_Angeles',
  dropoffLocationName: 'Hertz Denver Airport',
  dropoffTime: '2027-05-18T10:00:00',
  dropoffTimezone: 'America/Denver',
  confirmationNumber: 'CAR321',
  cost: 245.1,
  currency: 'usd',
  notes: 'Compact SUV',
};

describe('splitCarRental', () => {
  it('RENT-001: keeps each place, time and time zone of a one-way rental', () => {
    const [pickup, dropoff] = splitCarRental(rental);
    expect(pickup).toMatchObject({
      rental: 'pickup',
      name: 'Pick up rental car: Hertz',
      locationName: 'Hertz LAX',
      startTime: '2027-05-15T12:30:00',
      timezone: 'America/Los_Angeles',
      bookingReference: 'CAR321',
    });
    expect(dropoff).toMatchObject({
      rental: 'dropoff',
      name: 'Drop off rental car: Hertz',
      locationName: 'Hertz Denver Airport',
      address: '',
      startTime: '2027-05-18T10:00:00',
      timezone: 'America/Denver',
      bookingReference: 'CAR321',
    });
  });

  it('RENT-002: shares address and time zone when the car goes back to the same place', () => {
    const [, dropoff] = splitCarRental({ ...rental, dropoffLocationName: 'hertz lax', dropoffTimezone: undefined });
    expect(dropoff).toMatchObject({ address: rental.pickupAddress, timezone: 'America/Los_Angeles' });
  });

  it('RENT-003: puts the cost and notes on the pick-up only', () => {
    const [pickup, dropoff] = splitCarRental(rental);
    expect(pickup).toMatchObject({ cost: '245.1', currency: 'USD', notes: 'Compact SUV' });
    expect(dropoff).not.toHaveProperty('cost');
    expect(dropoff).not.toHaveProperty('currency');
    expect(dropoff).not.toHaveProperty('notes');
  });

  it('RENT-004: returns both halves with empty text for what is missing', () => {
    const [pickup, dropoff] = splitCarRental({ pickupTime: '2027-05-15', pickupTimezone: 'Nowhere/Land', company: null });
    expect(pickup).toEqual({
      rental: 'pickup', name: 'Pick up rental car', locationName: '', address: '',
      startTime: '2027-05-15', timezone: '', bookingReference: '',
    });
    expect(dropoff).toEqual({
      rental: 'dropoff', name: 'Drop off rental car', locationName: '', address: '',
      startTime: '', timezone: '', bookingReference: '',
    });
  });
});

describe('splitCarRental with details it cannot use', () => {
  it.each(['N/A', 'included', '200-245', '1.245', '3 days at 45'])('RENT-007: leaves the cost %p empty and quotes it in the notes', (cost) => {
    const [pickup] = splitCarRental({ ...rental, cost });
    expect(pickup.cost).toBe('');
    expect(pickup.notes).toBe(`Compact SUV\nCost on the booking: ${cost}`);
  });

  it.each([
    ['€245,10', undefined, '245.1', 'EUR'], ['1.245,10 EUR', '', '1245.1', 'EUR'], ['US$245.10', undefined, '245.1', 'USD'],
    ['CHF 90', undefined, '90', 'CHF'], ['$245.10', undefined, '245.1', ''], ['245 EUR', 'USD', '245', 'USD'], [245.125, 'USD', '245.13', 'USD'],
  ])('RENT-008: reads %p with currency %p', (cost, currency, amount, code) => {
    expect(splitCarRental({ ...rental, cost, currency })[0]).toMatchObject({ cost: amount, currency: code });
  });

  it('RENT-009: leaves an unreadable time empty and quotes it in that half', () => {
    const [pickup, dropoff] = splitCarRental({ ...rental, dropoffTime: 'May 18, 10 AM' });
    expect(dropoff).toMatchObject({ startTime: '', notes: 'Time on the booking: May 18, 10 AM' });
    expect(pickup.notes).toBe('Compact SUV');
  });

  it('RENT-010: does not share details between two branches that only have the same name', () => {
    const [, other] = splitCarRental({ ...rental, dropoffLocationName: 'Hertz LAX', dropoffAddress: 'Denver, CO', dropoffTimezone: '' });
    expect(other).toMatchObject({ address: 'Denver, CO', timezone: '' });
    const [, otherZone] = splitCarRental({ ...rental, dropoffLocationName: 'Hertz LAX' });
    expect(otherZone).toMatchObject({ address: '', timezone: 'America/Denver' });
  });
});

describe('rentalFromTransportation', () => {
  const day = (from: string, to: string) => ({ departureTime: `2027-05-15T${from}`, arrivalTime: `2027-05-15T${to}` });

  it('RENT-005: maps a rental filed as transport', () => {
    expect(rentalFromTransportation({ type: 'car_rental', carrier: 'Avis', fromLocationName: 'A', toLocationName: 'B' }))
      .toMatchObject({ company: 'Avis', pickupLocationName: 'A', dropoffLocationName: 'B' });
  });

  it.each([
    ['one-way with a rental company', { type: 'car', carrier: 'Hertz', fromLocationName: 'LAX', toLocationName: 'SFO' }],
    ['a rental company with no drop-off', { type: 'car', carrier: 'Budget Rent a Car', fromLocationName: 'LAX' }],
    ['lasting days', { type: 'car', carrier: 'Joe', departureTime: '2027-05-15T10:00', arrivalTime: '2027-05-18T10:00' }],
    ['same place, no times', { type: 'car', fromLocationName: 'JFK', toLocationName: 'jfk' }],
    ['the type "rental car"', { type: 'Rental Car' }],
  ])('RENT-005: is a rental: %s', (_label, data) => {
    expect(rentalFromTransportation(data)).not.toBeNull();
  });

  it.each([
    ['a transfer', { type: 'car', carrier: 'Uber', fromLocationName: 'JFK', toLocationName: 'Hotel', ...day('10:00', '11:00') }],
    ['a day tour from and to the hotel', { type: 'car', carrier: 'Lisbon Tours', fromLocationName: 'Hotel', toLocationName: 'Hotel', ...day('09:00', '17:00') }],
    ['a car with no details', { type: 'car' }],
    ['a bike rental', { type: 'bicycle_rental', carrier: 'Lime' }],
    ['a round-trip flight', { type: 'flight', fromLocationName: 'JFK', toLocationName: 'JFK' }],
    ['a company that only contains an everyday word', { type: 'car', carrier: 'National Express Coaches' }],
  ])('RENT-005: is not a rental: %s', (_label, data) => {
    expect(rentalFromTransportation(data)).toBeNull();
  });
});

describe('parseRentalCost', () => {
  it.each([
    ['245.10', 245.1], ['$1,245.10', 1245.1], ['245,10', 245.1], ["1'245.10", 1245.1], ['1 245,10', 1245.1], ['245.10 total', 245.1], ['0', 0], ['', null], [undefined, null],
  ])('RENT-006: reads %p as %p', (raw, expected) => {
    expect(parseRentalCost(raw, '').cost).toBe(expected);
  });

  it('RENT-006: takes a currency typed into the cost only when none is chosen', () => {
    expect(parseRentalCost('90 EUR', '')).toEqual({ cost: 90, currency: 'EUR' });
    expect(parseRentalCost('90 EUR', 'usd')).toEqual({ cost: 90, currency: 'USD' });
  });

  it.each(['free', '-5', '- $5', '1e3', '999999999', '1.245', '12,34,56'])('RENT-006: refuses %p', (raw) => {
    expect(() => parseRentalCost(raw, 'USD')).toThrow('Enter the cost as a number');
  });

  it('RENT-006: refuses a very long text at once', () => {
    const started = performance.now();
    expect(() => parseRentalCost(`1-${' '.repeat(200_000)}x`, 'USD')).toThrow('Enter the cost as a number');
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
