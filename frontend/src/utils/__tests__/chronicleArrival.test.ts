import { describe, it, expect } from 'vitest';
import { chronicleArrival, chronicleArrivalLabel } from '../chronicleArrival';
import { testBlock } from '../../components/chronicle/__tests__/chronicleTestBlocks';

const NY = 'America/New_York';
const TOKYO = 'Asia/Tokyo';
const LA = 'America/Los_Angeles';

const leg = (from: string, time: string | null, arrivalTime: string | null, endTimezone: string | null = null) =>
  testBlock('transportation-1', {
    timezone: from,
    time,
    allDay: false,
    raw: { name: '', notes: null, cost: null, currency: null, start: time, arrivalTime, endTimezone },
  });

const label = (block: ReturnType<typeof leg>, tripZone?: string) => {
  const arrival = chronicleArrival(block, tripZone);
  return arrival && chronicleArrivalLabel(arrival);
};

describe('chronicleArrival', () => {
  it('shows only the time for a same-day leg in the trip zone', () => {
    expect(label(leg(NY, '2027-03-12T22:02:00Z', '2027-03-12T23:45:00Z'), NY)).toBe('6:45 PM');
  });

  it('names the zone when it is not the trip zone', () => {
    expect(chronicleArrival(leg(LA, '2027-03-12T16:00:00Z', '2027-03-12T18:00:00Z', NY), LA)?.zone).toBe('EST');
  });

  it('adds the date when the leg crosses midnight in the trip zone', () => {
    expect(label(leg(NY, '2027-03-13T03:00:00Z', '2027-03-13T07:30:00Z'), NY)).toBe('2:30 AM, Sat,\u00a0Mar\u00a013');
  });

  it('counts midnight in the trip zone even when both local dates are the same', () => {
    // Tokyo 5 PM on 12 March to Los Angeles 10 AM on 12 March: 3 AM on the 13th in Tokyo.
    const block = leg(TOKYO, '2027-03-12T08:00:00Z', '2027-03-12T18:00:00Z', LA);
    expect(label(block, TOKYO)).toBe('10:00 AM PST, Fri,\u00a0Mar\u00a012');
  });

  it('adds the date when the arrival is on another local day, even if the trip zone stays on one', () => {
    // New York noon on 12 March to Tokyo 11 AM on 13 March: both 12 March in New York.
    const block = leg(NY, '2027-03-12T17:00:00Z', '2027-03-13T02:00:00Z', TOKYO);
    expect(chronicleArrival(block, NY)?.day).toBe('Sat,\u00a0Mar\u00a013');
  });

  it('follows the departure zone when the arrival has none', () => {
    expect(chronicleArrival(leg(TOKYO, '2027-03-12T01:00:00Z', '2027-03-12T03:00:00Z'), TOKYO)).toEqual({
      time: '12:00 PM',
      zone: null,
      day: null,
    });
  });

  it('has nothing to say without an arrival time, or for other kinds of item', () => {
    expect(chronicleArrival(leg(NY, '2027-03-12T17:00:00Z', null), NY)).toBeNull();
    expect(chronicleArrival(leg(NY, '2027-03-12T17:00:00Z', 'soon'), NY)).toBeNull();
    expect(chronicleArrival(testBlock('activity-1'), NY)).toBeNull();
  });
});
