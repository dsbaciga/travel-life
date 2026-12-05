import { describe, it, expect } from 'vitest';
import {
  buildTripDayUrl,
  buildTripItemUrl,
  buildTripLensUrl,
  buildTripPlaceUrl,
  buildTripViewUrl,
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

  it('opens a photo in the Photos view', () => {
    expect(buildTripItemUrl(5, { type: 'photo', id: 12 })).toBe('/trips/5?view=photos&photo=12');
  });

  it('opens an album in the Photos view', () => {
    expect(buildTripItemUrl(5, { type: 'album', id: 3 })).toBe('/trips/5?view=photos&album=3');
  });

  it.each([
    ['deadline', 'deadlines'],
    ['link', 'links'],
    ['companion', 'companions'],
  ] as const)('opens the %s section of Essentials', (type, section) => {
    expect(buildTripItemUrl(5, { type, id: 1 })).toBe(`/trips/5?view=essentials&section=${section}`);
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

describe('buildTripViewUrl', () => {
  it('builds a view link', () => {
    expect(buildTripViewUrl(5, 'budget')).toBe('/trips/5?view=budget');
    expect(buildTripViewUrl(5, 'photos')).toBe('/trips/5?view=photos');
  });

  it('carries the option that belongs to the view', () => {
    expect(buildTripViewUrl(5, 'essentials', { section: 'checklists' })).toBe(
      '/trips/5?view=essentials&section=checklists'
    );
    expect(buildTripViewUrl(5, 'photos', { photo: 4 })).toBe('/trips/5?view=photos&photo=4');
    expect(buildTripViewUrl(5, 'places', { place: 2 })).toBe('/trips/5?view=places&place=2');
  });

  it('drops an option the view does not use', () => {
    expect(buildTripViewUrl(5, 'budget', { section: 'links', photo: 1, place: 2 })).toBe(
      '/trips/5?view=budget'
    );
  });

  it('keeps the one-shot action only on the view that runs it', () => {
    expect(buildTripViewUrl(5, 'places', { action: 'new' })).toBe('/trips/5?view=places&action=new');
    expect(buildTripViewUrl(5, 'photos', { action: 'upload' })).toBe('/trips/5?view=photos&action=upload');
    expect(buildTripViewUrl(5, 'places', { action: 'upload' })).toBe('/trips/5?view=places');
    expect(buildTripViewUrl(5, 'photos', { action: 'new' })).toBe('/trips/5?view=photos');
  });
});

describe('buildTripLensUrl and helpers', () => {
  it('builds a lens link', () => {
    expect(buildTripLensUrl(5, 'logistics')).toBe('/trips/5?lens=logistics');
  });

  it('exposes the builders as one object', () => {
    const links = tripLinks;
    expect(links.itemUrl(5, { type: 'journal', id: 4 })).toBe('/trips/5?item=journal-4');
    expect(links.dayUrl(5, '2027-03-14')).toBe('/trips/5?day=2027-03-14');
    expect(links.placeUrl(5, 2)).toBe('/trips/5?view=places&place=2');
    expect(links.viewUrl(5, 'essentials', { section: 'links' })).toBe(
      '/trips/5?view=essentials&section=links'
    );
    expect(links.lensUrl(5, 'food')).toBe('/trips/5?lens=food');
  });

  it('recognises Chronicle item types', () => {
    expect(isChronicleItemType('food')).toBe(true);
    expect(isChronicleItemType('photo')).toBe(false);
  });
});
