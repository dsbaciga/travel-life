import { describe, it, expect } from 'vitest';
import {
  cityFromNominatimAddress,
  deriveCityFromAddress,
  deriveLocationCity,
  normalizeCity,
  resolveLocationCityUpdate,
} from '../cityFromAddress';

describe('normalizeCity', () => {
  it('trims, collapses whitespace and caps the length', () => {
    expect(normalizeCity('  New   York ')).toBe('New York');
    expect(normalizeCity('x'.repeat(300))).toHaveLength(200);
  });

  it('returns null for blank and non-string input', () => {
    expect(normalizeCity('   ')).toBeNull();
    expect(normalizeCity(null)).toBeNull();
    expect(normalizeCity(undefined)).toBeNull();
  });
});

describe('deriveCityFromAddress', () => {
  it.each([
    ['12 Rue de Rivoli, 75001 Paris, France', 'Paris'],
    ['1 Market St, San Francisco, CA 94103, USA', 'San Francisco'],
    ['Eiffel Tower, Paris, France', 'Paris'],
    ['Paris, France', 'Paris'],
    ['Brandenburger Tor, Pariser Platz, 10117 Berlin, Germany', 'Berlin'],
    ['Buckingham Palace, London SW1A 1AA, United Kingdom', 'London'],
    ['Shibuya Crossing, Shibuya City, Tokyo 150-0002, Japan', 'Tokyo'],
    ['Hotel Foo, 1011 AB Amsterdam, Netherlands', 'Amsterdam'],
    ['Golden Gate Bridge, Presidio, San Francisco, California, 94129, United States', 'San Francisco'],
    ['Pier 39, San Francisco, City and County of San Francisco, California, 94133, United States', 'San Francisco'],
    ['Tour Eiffel, Paris, France métropolitaine, 75007, France', 'Paris'],
  ])('finds the city in %s', (address, city) => {
    expect(deriveCityFromAddress(address)).toBe(city);
  });

  it.each([
    [null],
    [undefined],
    [''],
    ['Eiffel Tower'],
    ['123 Main Street'],
    ['Louvre, 75001'],
    ['Louvre, Rue de Rivoli'],
    ['France'],
    ['Hotel, Apt 5, 12345'],
  ])('answers null for %s', (address) => {
    expect(deriveCityFromAddress(address as string | null | undefined)).toBeNull();
  });
});

describe('cityFromNominatimAddress', () => {
  it('prefers city, then town, village, municipality and hamlet', () => {
    expect(cityFromNominatimAddress({ city: 'Lyon', town: 'Other' })).toBe('Lyon');
    expect(cityFromNominatimAddress({ town: 'Annecy' })).toBe('Annecy');
    expect(cityFromNominatimAddress({ village: 'Eze' })).toBe('Eze');
    expect(cityFromNominatimAddress({ municipality: 'Oslo' })).toBe('Oslo');
    expect(cityFromNominatimAddress({ hamlet: 'Tiny' })).toBe('Tiny');
  });

  it('never uses a district or suburb', () => {
    expect(cityFromNominatimAddress({ suburb: 'Shibuya', city_district: 'Shibuya City', county: 'X' })).toBeNull();
  });

  it('falls back to the state for city-states only', () => {
    expect(cityFromNominatimAddress({ state: 'Berlin' })).toBe('Berlin');
    expect(cityFromNominatimAddress({ state: 'Bavaria', county: 'Munich' })).toBeNull();
  });

  it('handles a missing address', () => {
    expect(cityFromNominatimAddress(undefined)).toBeNull();
    expect(cityFromNominatimAddress({})).toBeNull();
  });
});

describe('deriveLocationCity', () => {
  it('uses the supplied city over the address', () => {
    expect(deriveLocationCity('Lyon', 'Foo, Paris, France')).toBe('Lyon');
  });

  it('derives from the address when no city is supplied', () => {
    expect(deriveLocationCity(undefined, 'Foo, Paris, France')).toBe('Paris');
    expect(deriveLocationCity('  ', 'Foo, Paris, France')).toBe('Paris');
  });

  it('is null when neither knows', () => {
    expect(deriveLocationCity(null, 'Foo')).toBeNull();
  });
});

describe('resolveLocationCityUpdate', () => {
  const existing = { city: 'Paris', address: 'Foo, Paris, France', latitude: 48.8, longitude: 2.3 };

  it('leaves the city alone when nothing relevant changes', () => {
    expect(resolveLocationCityUpdate({ latitude: 48.8 }, existing)).toEqual({ city: undefined, resetLookup: false });
  });

  it('stores a supplied city and resets the lookup when it changes', () => {
    expect(resolveLocationCityUpdate({ city: 'Lyon' }, existing)).toEqual({ city: 'Lyon', resetLookup: true });
  });

  it('re-derives from the address when the city is cleared', () => {
    expect(resolveLocationCityUpdate({ city: null }, existing)).toEqual({ city: 'Paris', resetLookup: false });
  });

  it('re-derives when the address changes', () => {
    expect(resolveLocationCityUpdate({ address: 'Bar, Lyon, France' }, existing)).toEqual({
      city: 'Lyon',
      resetLookup: true,
    });
  });

  it('keeps the stored city when the new address has no recognisable one', () => {
    expect(resolveLocationCityUpdate({ address: 'Bar' }, existing)).toEqual({ city: undefined, resetLookup: true });
  });

  it('resets the lookup when the coordinates move', () => {
    expect(resolveLocationCityUpdate({ latitude: 45.7 }, existing)).toEqual({ city: undefined, resetLookup: true });
  });
});
