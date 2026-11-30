import { describe, it, expect } from 'vitest';
import { cityFromGeocode, countryCodeFromGeocode, type GeocodingResult } from '../geocoding.service';

const result = (address?: GeocodingResult['address']): GeocodingResult => ({
  place_id: 1,
  display_name: 'Somewhere',
  lat: '0',
  lon: '0',
  address,
});

describe('countryCodeFromGeocode', () => {
  it('upper-cases the geocoder country code', () => {
    expect(countryCodeFromGeocode(result({ country: 'France', country_code: 'fr' }))).toBe('FR');
  });

  it('returns undefined when the result has no usable code', () => {
    expect(countryCodeFromGeocode(result())).toBeUndefined();
    expect(countryCodeFromGeocode(result({ country: 'France' }))).toBeUndefined();
    expect(countryCodeFromGeocode(result({ country_code: 'fra' }))).toBeUndefined();
    expect(countryCodeFromGeocode(null)).toBeUndefined();
  });
});

describe('cityFromGeocode', () => {
  it('prefers city, then town, village, municipality and hamlet', () => {
    expect(cityFromGeocode(result({ city: 'Paris', town: 'Other' }))).toBe('Paris');
    expect(cityFromGeocode(result({ town: 'Lucca', village: 'Other' }))).toBe('Lucca');
    expect(cityFromGeocode(result({ village: 'Positano' }))).toBe('Positano');
    expect(cityFromGeocode(result({ municipality: 'Oia' }))).toBe('Oia');
    expect(cityFromGeocode(result({ hamlet: 'Tiny' }))).toBe('Tiny');
  });

  it('skips blank parts and returns undefined when there is none', () => {
    expect(cityFromGeocode(result({ city: '  ', town: 'Lucca' }))).toBe('Lucca');
    expect(cityFromGeocode(result({ country: 'France' }))).toBeUndefined();
    expect(cityFromGeocode(result())).toBeUndefined();
    expect(cityFromGeocode(null)).toBeUndefined();
  });
});
