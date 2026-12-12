import { describe, it, expect } from 'vitest';
import type { FoodLogEntryWithTrip } from '../../types/foodLog';
import type { SavedLink } from '../../types/savedLink';
import type { TripCitiesResponse } from '../../types/tripCities';
import {
  cityNearGap,
  gapWantsSuggestions,
  inboxLinkIdeas,
  nearestSavedPlaces,
  orderAgainMeals,
  visitWindow,
  type GapInput,
} from '../gapSuggestions';

const gap = (over: Partial<GapInput> = {}): GapInput => ({
  afterKey: 'a',
  beforeKey: 'b',
  startIso: '2027-03-01T10:00:00.000Z',
  endIso: '2027-03-01T13:00:00.000Z',
  freeMinutes: 180,
  near: { latitude: 48.86, longitude: 2.35 },
  ...over,
});

const place = (id: number, name: string, latitude: number | string | null, saved: boolean) => ({
  place: { id, name, latitude, longitude: latitude === null ? null : 2.35, parentId: null, address: null, city: null, countryCode: null, categoryId: null, isFavorite: false, excludeFromMap: false },
  saved,
});
const cities = (groups: Array<{ city: string | null; countryCode?: string | null; places: ReturnType<typeof place>[] }>) =>
  ({ cities: groups.map((g) => ({ key: g.city ?? '', city: g.city, countryCode: g.countryCode ?? null, places: g.places })) }) as unknown as TripCitiesResponse;

describe('gapWantsSuggestions / visitWindow', () => {
  it('needs an hour and a known position', () => {
    expect(gapWantsSuggestions(gap())).toBe(true);
    expect(gapWantsSuggestions(gap({ freeMinutes: 59 }))).toBe(false);
    expect(gapWantsSuggestions(gap({ near: null }))).toBe(false);
  });

  it('fills an hour from the gap start, or the whole gap when it is shorter', () => {
    expect(visitWindow(gap())).toEqual({ startTime: '2027-03-01T10:00:00.000Z', endTime: '2027-03-01T11:00:00.000Z' });
    expect(visitWindow(gap({ freeMinutes: 30 })).endTime).toBe('2027-03-01T10:30:00.000Z');
  });
});

describe('nearestSavedPlaces', () => {
  it('lists unused places with coordinates, nearest first, at most three', () => {
    const data = cities([
      { city: 'Paris', places: [place(1, 'Far', 49.5, true), place(2, 'Near', 48.87, true), place(3, 'Used', 48.86, false), place(4, 'No coords', null, true), place(5, 'String coords', '48.9', true), place(6, 'Mid', 49.0, true)] },
    ]);
    expect(nearestSavedPlaces(data, gap().near!).map((p) => p.name)).toEqual(['Near', 'String coords', 'Mid']);
  });

  it('is empty without data', () => {
    expect(nearestSavedPlaces(undefined, gap().near!)).toEqual([]);
  });
});

describe('cityNearGap', () => {
  it('takes the city of the nearest place that has one', () => {
    const data = cities([
      { city: null, places: [place(1, 'Unknown', 48.86, true)] },
      { city: 'Paris', countryCode: 'FR', places: [place(2, 'A', 48.9, false)] },
      { city: 'Lyon', countryCode: 'FR', places: [place(3, 'B', 45.7, false)] },
    ]);
    expect(cityNearGap(data, gap().near!)).toEqual({ city: 'Paris', countryCode: 'FR' });
    expect(cityNearGap(undefined, gap().near!)).toBeNull();
  });
});

describe('inboxLinkIdeas', () => {
  const link = (id: number, title: string | null, tripId: number | null = null) => ({ id, title, tripId, url: `https://example.com/${id}` }) as SavedLink;
  it('keeps unassigned, titled links, three at most', () => {
    const ideas = inboxLinkIdeas([link(1, 'A'), link(2, null), link(3, 'C', 9), link(4, ' D '), link(5, 'E'), link(6, 'F')]);
    expect(ideas.map((i) => i.title)).toEqual(['A', 'D', 'E']);
  });
});

describe('orderAgainMeals', () => {
  const meal = (id: number, restaurantName: string, over: Partial<FoodLogEntryWithTrip> = {}) =>
    ({ id, tripId: 7, locationId: 70 + id, restaurantName, dish: 'Ramen', orderAgain: true, location: { id: 70 + id, name: restaurantName, city: 'Paris', countryCode: 'FR' }, ...over }) as FoodLogEntryWithTrip;
  const paris = { city: 'Paris', countryCode: 'FR' };

  it('keeps order-again meals in the same city, once per restaurant and dish', () => {
    const ideas = orderAgainMeals(
      [meal(1, 'Chez A'), meal(2, 'Chez A'), meal(3, 'Chez B', { orderAgain: false }), meal(4, 'Chez C', { location: { id: 1, name: 'x', city: 'Lyon' } }), meal(5, 'Chez D', { location: null })],
      paris,
      7
    );
    expect(ideas.map((i) => i.restaurantName)).toEqual(['Chez A']);
  });

  it('only reuses the place when the meal is from this trip, and needs a known city', () => {
    expect(orderAgainMeals([meal(1, 'Chez A')], paris, 7)[0].locationId).toBe(71);
    expect(orderAgainMeals([meal(1, 'Chez A')], paris, 8)[0].locationId).toBeNull();
    expect(orderAgainMeals([meal(1, 'Chez A')], null, 7)).toEqual([]);
  });

  it('does not match a different country with the same city name', () => {
    expect(orderAgainMeals([meal(1, 'Chez A', { location: { id: 1, name: 'x', city: 'Paris', countryCode: 'US' } })], paris, 7)).toEqual([]);
  });
});
