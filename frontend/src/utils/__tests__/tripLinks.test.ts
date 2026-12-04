import { describe, it, expect } from 'vitest';
import {
  buildTripDayUrl,
  buildTripItemUrl,
  buildTripPlaceUrl,
  buildTripTabUrl,
  tripLinks,
  isChronicleItemType,
} from '../tripLinks';

describe('buildTripItemUrl', () => {
  it('uses item and day', () => {
    expect(buildTripItemUrl(5, { type: 'activity', id: 9, day: '2027-03-14' })).toBe(
      '/trips/5?day=2027-03-14&item=activity-9'
    );
  });

  it('omits day when unknown or malformed', () => {
    expect(buildTripItemUrl(5, { type: 'lodging', id: 2 })).toBe('/trips/5?item=lodging-2');
    expect(buildTripItemUrl(5, { type: 'lodging', id: 2, day: '14/03' })).toBe(
      '/trips/5?item=lodging-2'
    );
    expect(buildTripItemUrl(5, { type: 'lodging', id: 2, day: null })).toBe(
      '/trips/5?item=lodging-2'
    );
  });

  it.each([
    ['deadline', 'deadlines'],
    ['link', 'links'],
    ['companion', 'companions'],
    ['album', 'photos'],
  ] as const)('opens the %s tab', (type, tab) => {
    expect(buildTripItemUrl(5, { type, id: 1 })).toBe(`/trips/5?tab=${tab}`);
  });
});

describe('buildTripDayUrl', () => {
  it('selects the day', () => {
    expect(buildTripDayUrl(5, '2027-03-14')).toBe('/trips/5?day=2027-03-14');
  });

  it('falls back to the trip when there is no usable day', () => {
    expect(buildTripDayUrl(5, null)).toBe('/trips/5');
    expect(buildTripDayUrl(5, 'nope')).toBe('/trips/5');
  });
});

describe('buildTripPlaceUrl', () => {
  it('opens the Places view in the Chronicle', () => {
    expect(buildTripPlaceUrl(5, undefined)).toBe('/trips/5?view=places');
    expect(buildTripPlaceUrl(5, 8)).toBe('/trips/5?view=places&place=8');
  });
});

describe('buildTripTabUrl and helpers', () => {
  it('builds a tab link', () => {
    expect(buildTripTabUrl(5, 'photos')).toBe('/trips/5?tab=photos');
  });

  it('exposes the builders as one object', () => {
    const links = tripLinks;
    expect(links.itemUrl(5, { type: 'journal', id: 4 })).toBe('/trips/5?item=journal-4');
    expect(links.dayUrl(5, '2027-03-14')).toBe('/trips/5?day=2027-03-14');
    expect(links.placeUrl(5, 2)).toBe('/trips/5?view=places&place=2');
    expect(links.tabUrl(5, 'links')).toBe('/trips/5?tab=links');
  });

  it('recognises Chronicle item types', () => {
    expect(isChronicleItemType('food')).toBe(true);
    expect(isChronicleItemType('photo')).toBe(false);
  });
});
