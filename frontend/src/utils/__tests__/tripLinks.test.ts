import { describe, it, expect } from 'vitest';
import {
  buildTripDayUrl,
  buildTripItemUrl,
  buildTripPlaceUrl,
  buildTripTabUrl,
  createTripLinks,
  isChronicleItemType,
} from '../tripLinks';

describe('buildTripItemUrl', () => {
  it('uses item and day in the Chronicle', () => {
    expect(buildTripItemUrl(5, { type: 'activity', id: 9, day: '2027-03-14' }, 'chronicle')).toBe(
      '/trips/5?day=2027-03-14&item=activity-9'
    );
  });

  it('omits day when unknown or malformed', () => {
    expect(buildTripItemUrl(5, { type: 'lodging', id: 2 }, 'chronicle')).toBe('/trips/5?item=lodging-2');
    expect(buildTripItemUrl(5, { type: 'lodging', id: 2, day: '14/03' }, 'chronicle')).toBe(
      '/trips/5?item=lodging-2'
    );
    expect(buildTripItemUrl(5, { type: 'lodging', id: 2, day: null }, 'chronicle')).toBe(
      '/trips/5?item=lodging-2'
    );
  });

  it.each([
    ['activity', 'activities'],
    ['transportation', 'transportation'],
    ['lodging', 'lodging'],
    ['custom', 'custom'],
    ['food', 'food-log'],
    ['journal', 'journal'],
    ['expense', 'budget'],
  ] as const)('keeps ?tab=&edit= for %s in tabs and sidebar', (type, tab) => {
    expect(buildTripItemUrl(5, { type, id: 3, day: '2027-03-14' }, 'tabs')).toBe(
      `/trips/5?tab=${tab}&edit=3`
    );
    expect(buildTripItemUrl(5, { type, id: 3 }, 'sidebar')).toBe(`/trips/5?tab=${tab}&edit=3`);
    expect(buildTripItemUrl(5, { type, id: 3 }, 'chronicle')).toBe(`/trips/5?item=${type}-3`);
  });

  it('opens a photo in the lightbox in every layout', () => {
    for (const layout of ['chronicle', 'tabs', 'sidebar'] as const) {
      expect(buildTripItemUrl(5, { type: 'photo', id: 12 }, layout)).toBe('/trips/5?tab=photos&photo=12');
    }
  });

  it.each([
    ['deadline', 'deadlines'],
    ['link', 'links'],
    ['companion', 'companions'],
    ['album', 'photos'],
  ] as const)('keeps the %s tab in every layout', (type, tab) => {
    for (const layout of ['chronicle', 'tabs', 'sidebar'] as const) {
      expect(buildTripItemUrl(5, { type, id: 1 }, layout)).toBe(`/trips/5?tab=${tab}`);
    }
  });
});

describe('buildTripDayUrl', () => {
  it('selects the day in the Chronicle', () => {
    expect(buildTripDayUrl(5, '2027-03-14', 'chronicle')).toBe('/trips/5?day=2027-03-14');
  });

  it('falls back to the trip when there is no usable day or no day deep link', () => {
    expect(buildTripDayUrl(5, null, 'chronicle')).toBe('/trips/5');
    expect(buildTripDayUrl(5, 'nope', 'chronicle')).toBe('/trips/5');
    expect(buildTripDayUrl(5, null, 'tabs')).toBe('/trips/5');
    expect(buildTripDayUrl(5, 'nope', 'sidebar')).toBe('/trips/5');
  });

  it('opens the Timeline tab at the day in the tabs and sidebar layouts', () => {
    expect(buildTripDayUrl(5, '2027-03-14', 'tabs')).toBe('/trips/5?tab=timeline&day=2027-03-14');
    expect(buildTripDayUrl(5, '2027-03-14', 'sidebar')).toBe('/trips/5?tab=timeline&day=2027-03-14');
  });
});

describe('buildTripPlaceUrl', () => {
  it('opens the Places view in the Chronicle', () => {
    expect(buildTripPlaceUrl(5, undefined, 'chronicle')).toBe('/trips/5?view=places');
    expect(buildTripPlaceUrl(5, 8, 'chronicle')).toBe('/trips/5?view=places&place=8');
  });

  it('opens the Places tab in tabs and sidebar', () => {
    expect(buildTripPlaceUrl(5, undefined, 'tabs')).toBe('/trips/5?tab=places');
    expect(buildTripPlaceUrl(5, 8, 'sidebar')).toBe('/trips/5?tab=places&highlight=8');
  });
});

describe('buildTripTabUrl and helpers', () => {
  it('builds a tab link', () => {
    expect(buildTripTabUrl(5, 'photos')).toBe('/trips/5?tab=photos');
  });

  it('binds builders to a layout', () => {
    const links = createTripLinks('chronicle');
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
