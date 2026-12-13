import { describe, it, expect } from '@jest/globals';
import { parseCsvRows, parseGoogleTakeoutFile } from '../googleMapsImport.service';

describe('googleMapsImport.service parsers', () => {
  it('parses Google Takeout GeoJSON Saved Places.json', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-9.1393, 38.7223] },
          properties: {
            Title: 'Pastéis de Belém',
            'Google Maps URL': 'http://maps.google.com/?cid=12345',
            location: {
              name: 'Pastéis de Belém',
              address: 'R. de Belém 84 92, Lisboa',
              country_code: 'pt',
            },
            Comment: 'Best custard tarts',
          },
        },
      ],
    });

    const places = parseGoogleTakeoutFile(geojson, 'Saved Places.json');
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({
      name: 'Pastéis de Belém',
      address: 'R. de Belém 84 92, Lisboa',
      countryCode: 'PT',
      latitude: 38.7223,
      longitude: -9.1393,
      notes: 'Best custard tarts',
    });
  });

  it('parses Google Takeout Saved CSV list with quoted commas and extracts URL coordinates', () => {
    const csv = [
      'Title,Note,URL,Tags,Comment',
      '"Café Central, Vienna","Try the strudel","https://www.google.com/maps/place/Cafe+Central/@48.2104,16.3654,17z","",',
    ].join('\n');

    expect(parseCsvRows(csv)).toHaveLength(2);
    const places = parseGoogleTakeoutFile(csv, 'Favorites.csv');
    expect(places).toHaveLength(1);
    expect(places[0].name).toBe('Café Central, Vienna');
    expect(places[0].notes).toBe('Try the strudel');
    expect(places[0].latitude).toBeCloseTo(48.2104, 4);
    expect(places[0].longitude).toBeCloseTo(16.3654, 4);
  });
});
