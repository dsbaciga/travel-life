import { describe, it, expect } from '@jest/globals';
import { findSamePlace, isSamePlace } from '../placeDuplicates';

const cafe = { name: 'Café Central', latitude: 48.2104, longitude: 16.3654 };

describe('isSamePlace', () => {
  it('matches the same Google place id whatever the names', () => {
    expect(isSamePlace({ name: 'A', googlePlaceId: 'p1' }, { name: 'B', googlePlaceId: 'p1' })).toBe(true);
  });

  it('keeps two different place ids apart even with the same name and spot', () => {
    expect(
      isSamePlace({ ...cafe, googlePlaceId: 'p1' }, { ...cafe, googlePlaceId: 'p2' })
    ).toBe(false);
  });

  it('matches the same name close together, ignoring case and spacing', () => {
    expect(isSamePlace(cafe, { name: '  café   central ', latitude: 48.2108, longitude: 16.3657 })).toBe(true);
  });

  it('keeps two branches of a chain apart', () => {
    expect(
      isSamePlace(
        { name: 'Starbucks', latitude: 48.2104, longitude: 16.3654 },
        { name: 'Starbucks', latitude: 48.22, longitude: 16.38 }
      )
    ).toBe(false);
  });

  it('does not match different names', () => {
    expect(isSamePlace(cafe, { ...cafe, name: 'Café Landtmann' })).toBe(false);
  });

  it('compares addresses when a side has no coordinates', () => {
    const a = { name: 'Starbucks', address: '1 Main St' };
    expect(isSamePlace(a, { name: 'Starbucks', address: '1 main st', latitude: 1, longitude: 2 })).toBe(true);
    expect(isSamePlace(a, { name: 'Starbucks', address: '9 High St', latitude: 1, longitude: 2 })).toBe(false);
  });

  it('compares Maps links when both have one', () => {
    const a = { name: 'Starbucks', googleMapsUrl: 'https://www.google.com/maps/place/A/' };
    expect(isSamePlace(a, { name: 'Starbucks', googleMapsUrl: 'https://www.google.com/maps/place/A' })).toBe(true);
    expect(isSamePlace(a, { name: 'Starbucks', googleMapsUrl: 'https://www.google.com/maps/place/B' })).toBe(false);
  });

  it('treats the same name as a duplicate when nothing else can be compared', () => {
    expect(isSamePlace({ name: 'Starbucks' }, { name: 'Starbucks', address: '1 Main St' })).toBe(true);
  });
});

describe('isSamePlace definiteOnly', () => {
  const a = { name: 'Starbucks', googleMapsUrl: 'https://maps.example/a' };

  it('does not merge same-named places on the name alone', () => {
    expect(isSamePlace(a, { name: 'Starbucks', googleMapsUrl: 'https://maps.example/b' }, { definiteOnly: true })).toBe(false);
    expect(isSamePlace({ name: 'Starbucks' }, { name: 'Starbucks', address: '1 Main St' }, { definiteOnly: true })).toBe(false);
    expect(isSamePlace({ name: 'Starbucks' }, { name: 'Starbucks', address: '1 Main St' })).toBe(true);
  });

  it('still matches on a place id, the same link, the same address or close coordinates', () => {
    const opts = { definiteOnly: true };
    expect(isSamePlace({ name: 'A', googlePlaceId: 'p' }, { name: 'B', googlePlaceId: 'p' }, opts)).toBe(true);
    expect(isSamePlace(a, { name: 'Other title', googleMapsUrl: 'https://maps.example/a' }, opts)).toBe(true);
    expect(isSamePlace({ name: 'X', address: '1 Main St' }, { name: 'x', address: '1 main st' }, opts)).toBe(true);
    expect(isSamePlace(cafe, { ...cafe }, opts)).toBe(true);
  });
});

describe('findSamePlace', () => {
  it('returns the matching known place', () => {
    const known = [{ id: 1, name: 'Other' }, { id: 2, ...cafe }];
    expect(findSamePlace(cafe, known)?.id).toBe(2);
    expect(findSamePlace({ name: 'Nope' }, known)).toBeUndefined();
  });
});
