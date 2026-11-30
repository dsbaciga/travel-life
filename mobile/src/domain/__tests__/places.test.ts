/**
 * The place picker's logic and the Cities view's row models.
 *
 * - PICK-001: Search ranks names that start with the text first, then names, cities and addresses
 * - PICK-002: A new place takes the city typed, else the one in its address, and needs a name
 * - PICK-003: A new place joins the trip's existing city: its spelling and its country
 * - PICK-004: Labels read "name · city"; a place that is gone resolves to nothing
 * - PICK-005: The trip's cities are listed most used first, one spelling each
 * - CITY-101: A place's items are one chronological list, each read on its own clock
 * - CITY-102: A group's first date reads a date-only value as its own day and an instant on the trip's clock
 * - CITY-103: Thumbnails come from the phone for a pending photo, else the server with the sign-in
 */
import { describe, expect, it } from 'vitest';
import type { LocationDto } from '@travel-life/shared';
import { describeFirstDate, describeWhen, photoThumbnailSource, placeItemRows } from '../cities';
import { buildNewPlace, findPlace, placeLabelFor, searchPlaces, tripCityNames } from '../places';

const loc = (id: number, name: string, city: string | null, address: string | null = null, countryCode = 'FR') =>
  ({ id, tripId: 1, name, city, address, countryCode }) as unknown as LocationDto;

describe('place picker', () => {
  const places = [
    loc(1, 'Louvre', 'Paris', '99 Rue de Rivoli'),
    loc(2, 'Hotel Louvre Rivoli', 'Paris'),
    loc(3, 'Café de Flore', 'Paris', '172 Boulevard Saint-Germain'),
    loc(4, 'Colosseum', 'Rome', 'Piazza del Colosseo', 'IT'),
    loc(5, 'Mystery spot', null),
  ];

  it('PICK-001: search ranks names that start with the text first, then names, cities and addresses', () => {
    expect(searchPlaces(places, 'louvre').map((p) => p.id)).toEqual([1, 2]);
    expect(searchPlaces(places, 'rome').map((p) => p.id)).toEqual([4]);
    expect(searchPlaces(places, 'rivoli').map((p) => p.id)).toEqual([2, 1]);
    // Accents and case do not matter.
    expect(searchPlaces(places, 'CAFE').map((p) => p.id)).toEqual([3]);
    // No text: by city, places with no city last.
    expect(searchPlaces(places, '').map((p) => p.id)).toEqual([3, 2, 1, 4, 5]);
  });

  it('PICK-002: a new place takes the city typed, else the one in its address, and needs a name', () => {
    const typed = buildNewPlace({ name: ' Cafe ', city: 'Lyon', address: '1 Rue X, 75001 Paris, France' });
    expect(typed.ok && typed.input).toMatchObject({ name: 'Cafe', city: 'Lyon', countryCode: 'FR' });

    const derived = buildNewPlace({ name: 'Louvre', address: '99 Rue de Rivoli, 75001 Paris, France' });
    expect(derived.ok && derived.input).toMatchObject({ city: 'Paris', countryCode: 'FR', latitude: null });

    const bare = buildNewPlace({ name: 'Somewhere' });
    expect(bare.ok && bare.input).toMatchObject({ city: null, countryCode: null, address: null, isFavorite: false });

    expect(buildNewPlace({ name: '   ' })).toEqual({ ok: false, errors: { name: 'Add a name for this place.' } });
    expect(buildNewPlace({ name: 'x'.repeat(501) }).ok).toBe(false);

    const pinned = buildNewPlace({ name: 'Pin', latitude: 48.85, longitude: 2.35 });
    expect(pinned.ok && pinned.input).toMatchObject({ latitude: 48.85, longitude: 2.35 });
  });

  it('PICK-003: a new place joins the trips existing city: its spelling and its country', () => {
    const built = buildNewPlace({ name: 'Bakery', city: 'PARIS' }, places);
    expect(built.ok && built.input).toMatchObject({ city: 'Paris', countryCode: 'FR' });
    // A city the trip has not got keeps what was typed, with no country to borrow.
    const fresh = buildNewPlace({ name: 'Bakery', city: 'Nice' }, places);
    expect(fresh.ok && fresh.input).toMatchObject({ city: 'Nice', countryCode: null });
  });

  it('PICK-004: labels read name and city; a place that is gone resolves to nothing', () => {
    expect(placeLabelFor(places, 1)).toBe('Louvre · Paris');
    expect(placeLabelFor(places, 5)).toBe('Mystery spot');
    expect(placeLabelFor(places, 99)).toBeNull();
    expect(placeLabelFor(places, null)).toBeNull();
    expect(findPlace(places, '4' as unknown as number)?.name).toBe('Colosseum');
  });

  it('PICK-005: the trips cities are listed most used first, one spelling each', () => {
    expect(tripCityNames([...places, loc(6, 'Another', 'PARIS')])).toEqual(['Paris', 'Rome']);
  });
});

describe('cities view rows', () => {
  const zone = (...candidates: (string | null | undefined)[]) => candidates.find(Boolean) ?? 'Europe/Paris';

  it('CITY-101: a places items are one chronological list, each read on its own clock', () => {
    const rows = placeItemRows(
      {
        activities: [
          { id: 1, name: 'Dinner', allDay: false, startTime: '2026-06-02T18:30:00.000Z', timezone: 'America/New_York' },
        ] as never,
        lodging: [{ id: 2, name: 'Hotel', checkInDate: '2026-06-01T14:00:00.000Z', timezone: null }] as never,
        customItems: [],
        foodLog: [{ id: 3, dish: '', restaurantName: 'Chez Paul', date: '2026-06-02T00:00:00.000Z' }] as never,
        journal: [{ id: 4, title: null, date: '2026-06-03T00:00:00.000Z' }] as never,
        transportation: [
          {
            leg: { id: 5, type: 'train', scheduledStart: '2026-06-04T07:00:00.000Z', scheduledEnd: null, startTimezone: null },
            roles: ['start'],
          },
        ] as never,
      },
      'Europe/Paris',
      zone
    );
    expect(rows.map((r) => [r.kind, r.title])).toEqual([
      ['LODGING', 'Hotel'],
      ['FOOD_LOG', 'Chez Paul'],
      ['ACTIVITY', 'Dinner'],
      ['JOURNAL_ENTRY', 'Journal entry'],
      ['TRANSPORTATION', 'Train departs'],
    ]);
    // 18:30Z is 2:30 PM in New York (the activity's own zone), on the same day.
    expect(rows[2].when).toBe('Tue, Jun 2 · 2:30 PM');
    // A stay is a day, a meal is a day: nothing is shifted by a zone.
    expect(rows[0].when).toBe('Mon, Jun 1');
    expect(rows[1].when).toBe('Tue, Jun 2');
  });

  it('CITY-102: a first date reads a date-only value as its own day and an instant on the trips clock', () => {
    expect(describeFirstDate('2026-06-02T00:00:00.000Z', 'America/Los_Angeles')).toBe('Jun 2');
    expect(describeFirstDate('2026-06-02T03:00:00.000Z', 'America/Los_Angeles')).toBe('Jun 1');
    expect(describeFirstDate(null, 'Europe/Paris')).toBeNull();
    expect(describeWhen('2026-06-02T00:30:00.000Z', 'Asia/Tokyo', true)).toBe('Tue, Jun 2');
  });

  it('CITY-103: thumbnails come from the phone for a pending photo, else the server with the sign-in', () => {
    const server = { assetBase: 'https://trips.example.com', accessToken: 'tok' };
    expect(photoThumbnailSource({ pendingUri: 'file:///a.jpg', thumbnailPath: null, localPath: null }, server)).toEqual({
      uri: 'file:///a.jpg',
    });
    expect(photoThumbnailSource({ pendingUri: null, thumbnailPath: '/uploads/thumbs/a.jpg', localPath: null }, server)).toEqual({
      uri: 'https://trips.example.com/uploads/thumbs/a.jpg',
      headers: { Authorization: 'Bearer tok' },
    });
    expect(photoThumbnailSource({ pendingUri: null, thumbnailPath: null, localPath: 'photos/a.jpg' }, server)?.uri).toBe(
      'https://trips.example.com/uploads/photos/a.jpg'
    );
    expect(photoThumbnailSource({ pendingUri: null, thumbnailPath: null, localPath: null }, server)).toBeNull();
    expect(photoThumbnailSource({ pendingUri: null, thumbnailPath: '/uploads/a.jpg', localPath: null }, null)).toBeNull();
  });
});
