/**
 * Row titles and day labels, worded like the web app
 *
 * Test cases:
 * - ROW-001: Stay rows read "Check in: X", "Check out: X", "Staying at X"
 * - ROW-002: Transport reads "A to B", or the kind when an end is missing; carrier and number lead the subtitle
 * - ROW-003: Days count from the trip's start date; outside days are "Before the trip" / "After the trip"
 * - ROW-004: With no trip dates, days count by position among the listed days
 * - ROW-005: A leg's timeline row carries the title and subtitle
 * - ROW-006: Link groups and form labels use the word list (Places, Stays, Confirmation number)
 */
import { describe, expect, it } from 'vitest';
import { ENTITY_FORMS } from '../../lib/entityForms';
import { linkGroupLabel, linkGroupLabelInline } from '../../lib/labels';
import {
  stayRowTitle,
  transportCarrierLine,
  transportRowTitle,
  tripDayLabel,
  UNTITLED_JOURNAL_ENTRY,
} from '../rowTitles';
import { buildTimelineItems } from '../timeline';

const TRIP = { startDate: '2026-06-02T00:00:00.000Z', endDate: '2026-06-04T00:00:00.000Z' };

describe('row titles', () => {
  it('ROW-001: stay rows', () => {
    expect(stayRowTitle('check-in', 'Hotel Alfama')).toBe('Check in: Hotel Alfama');
    expect(stayRowTitle('check-out', 'Hotel Alfama')).toBe('Check out: Hotel Alfama');
    expect(stayRowTitle('staying', 'Hotel Alfama')).toBe('Staying at Hotel Alfama');
    expect(UNTITLED_JOURNAL_ENTRY).toBe('Untitled entry');
  });

  it('ROW-002: transport rows', () => {
    expect(transportRowTitle('Lisbon', 'Porto', 'Train')).toBe('Lisbon to Porto');
    expect(transportRowTitle(null, 'Porto', 'Train')).toBe('Train');
    expect(transportRowTitle('Lisbon', '', 'Flight')).toBe('Flight');
    expect(transportCarrierLine('TAP', '1234')).toBe('TAP 1234');
    expect(transportCarrierLine(null, null)).toBeNull();
  });
});

describe('tripDayLabel', () => {
  it('ROW-003: counts from the trip start; outside days have names', () => {
    expect(tripDayLabel(TRIP, '2026-06-02')).toBe('Day 1');
    expect(tripDayLabel(TRIP, '2026-06-04')).toBe('Day 3');
    expect(tripDayLabel(TRIP, '2026-06-01')).toBe('Before the trip');
    expect(tripDayLabel(TRIP, '2026-06-05')).toBe('After the trip');
    // An early flight adds a day to the list but does not move Day 1.
    expect(tripDayLabel(TRIP, '2026-06-02', ['2026-06-01', '2026-06-02'])).toBe('Day 1');
  });

  it('ROW-004: with no usable dates, counts by position among the listed days', () => {
    const undated = { startDate: null, endDate: null } as unknown as typeof TRIP;
    expect(tripDayLabel(undated, '2026-06-09', ['2026-06-08', '2026-06-09'])).toBe('Day 2');
    expect(tripDayLabel(undated, '2026-06-10', [])).toBeNull();
  });
});

describe('timeline rows', () => {
  it('ROW-005: a leg reads "A to B" with carrier and number as the subtitle', () => {
    const leg = {
      id: 1,
      tripId: 10,
      type: 'flight',
      startLocationId: null,
      startLocationText: 'Lisbon',
      endLocationId: null,
      endLocationText: 'Porto',
      scheduledStart: '2026-06-02T09:00:00Z',
      scheduledEnd: null,
      startTimezone: null,
      endTimezone: null,
      actualStart: null,
      actualEnd: null,
      company: 'TAP',
      referenceNumber: '1234',
      seatNumber: null,
      bookingReference: null,
      cost: null,
      currency: null,
      status: 'on_time',
      delayMinutes: null,
      notes: null,
    };
    const empty = { activities: [], lodging: [], customItems: [] };
    const [row] = buildTimelineItems({ ...empty, transportation: [leg] } as never, 'Europe/Lisbon', null);
    expect(row.title).toBe('Lisbon to Porto');
    expect(row.subtitle).toBe('TAP 1234');
    const [bare] = buildTimelineItems(
      { ...empty, transportation: [{ ...leg, company: null, referenceNumber: null }] } as never,
      'Europe/Lisbon',
      null
    );
    expect(bare.subtitle).toBe('Flight');
  });
});

describe('labels', () => {
  it('ROW-006: word list wording', () => {
    expect(ENTITY_FORMS.LOCATION.title).toBe('Place');
    expect(ENTITY_FORMS.LOCATION.noun).toBe('place');
    const labels = Object.values(ENTITY_FORMS).flatMap((form) => form.fields.map((field) => field.label));
    expect(labels).toContain('Confirmation number');
    expect(labels).not.toContain('Booking reference');
    expect(linkGroupLabel('LOCATION')).toBe('Places');
    expect(linkGroupLabel('LODGING')).toBe('Stays');
    expect(linkGroupLabel('TRANSPORTATION')).toBe('Transport');
    expect(linkGroupLabelInline('SAVED_LINK')).toBe('saved links');
    expect(linkGroupLabelInline('PDF_IMPORT')).toBe('PDF imports');
  });
});
