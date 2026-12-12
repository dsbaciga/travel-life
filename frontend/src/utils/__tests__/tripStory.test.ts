import { describe, it, expect } from 'vitest';
import {
  buildTripStory,
  buildStoryPrompts,
  pickBestMeals,
  pickIntroEntry,
  type BuildStoryInput,
  type StoryPhoto,
} from '../tripStory';
import { buildPublicTripStory } from '../publicTripStory';
import type { PublicTrip } from '../../services/share.service';

const resolveTz = (...c: Array<string | null | undefined>) => c.find((x) => x) ?? 'UTC';

const photo = (id: number, takenAt: string | null, starred = false): StoryPhoto => ({
  id,
  caption: null,
  takenAt,
  starred,
  source: 'local',
  thumbnailPath: `/t/${id}`,
  fullPath: `/f/${id}`,
});

const base = (over: Partial<BuildStoryInput> = {}): BuildStoryInput => ({
  title: 'Portugal',
  description: null,
  startDate: '2027-05-01T00:00:00.000Z',
  endDate: '2027-05-04T00:00:00.000Z',
  tripTimezone: 'Europe/Lisbon',
  resolveTz,
  journal: [],
  photos: [],
  activities: [],
  meals: [],
  ...over,
});

describe('buildTripStory', () => {
  it('lists every day of the trip and folds the empty ones away', () => {
    const model = buildTripStory(
      base({ journal: [{ id: 1, title: 'Arrival', content: 'We landed.', date: '2027-05-01' }] })
    );
    expect(model.days.map((d) => d.key)).toEqual(['2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04']);
    expect(model.storyDays.map((d) => d.key)).toEqual(['2027-05-01']);
    expect(model.quietDays).toHaveLength(3);
    expect(model.days[0].number).toBe(1);
    expect(model.dayCountLabel).toBe('4 days');
  });

  it('measures a photo in the trip zone, so an evening photo stays on its day', () => {
    const model = buildTripStory(base({ photos: [photo(1, '2027-05-02T23:30:00.000Z')], tripTimezone: 'Asia/Tokyo' }));
    // 23:30 UTC is already the 3rd in Tokyo.
    expect(model.days.find((d) => d.key === '2027-05-03')?.photoCount).toBe(1);
  });

  it('features starred photos, else the first three', () => {
    const day = '2027-05-02T12:00:00.000Z';
    const four = [1, 2, 3, 4].map((id) => photo(id, day));
    expect(buildTripStory(base({ photos: four })).days[1].photos.map((p) => p.id)).toEqual([1, 2, 3]);
    const starred = [...four.slice(0, 3), photo(9, day, true)];
    expect(buildTripStory(base({ photos: starred })).days[1].photos.map((p) => p.id)).toEqual([9]);
  });

  it('orders a day places by start time and names each place once', () => {
    const place = (key: string, name: string) => ({ key, name, latitude: 38.7, longitude: -9.1 });
    const model = buildTripStory(
      base({
        activities: [
          { id: 2, name: 'Lunch', startIso: '2027-05-02T12:00:00.000Z', timezone: null, place: place('b', 'Time Out Market') },
          { id: 1, name: 'Walk', startIso: '2027-05-02T09:00:00.000Z', timezone: null, place: place('a', 'Alfama') },
          { id: 3, name: 'Again', startIso: '2027-05-02T15:00:00.000Z', timezone: null, place: place('a', 'Alfama') },
        ],
      })
    );
    expect(model.days[1].places.map((p) => p.name)).toEqual(['Alfama', 'Time Out Market']);
  });

  it('keeps meals that are rated 4+ or worth ordering again, and takes the day from the activity', () => {
    const model = buildTripStory(
      base({
        activities: [{ id: 5, name: 'Dinner', startIso: '2027-05-03T19:00:00.000Z', timezone: null, place: null }],
        meals: [
          { id: 1, restaurantName: 'A', dish: 'Soup', date: null, activityId: 5, rating: 5, orderAgain: false },
          { id: 2, restaurantName: 'B', dish: 'Meh', date: null, activityId: 5, rating: 2, orderAgain: false },
          { id: 3, restaurantName: 'C', dish: 'Tart', date: '2027-05-03', activityId: null, rating: 3, orderAgain: true },
        ],
      })
    );
    expect(model.days[2].meals.map((m) => m.id)).toEqual([3, 1]);
    expect(pickBestMeals([])).toEqual([]);
  });

  it('shows a day outside the trip dates when it holds something', () => {
    const model = buildTripStory(base({ journal: [{ id: 1, title: null, content: 'Before.', date: '2027-04-29' }] }));
    expect(model.days[0].key).toBe('2027-04-29');
    expect(model.days[0].number).toBeNull();
  });

  it('survives a trip with no dates and no content', () => {
    const model = buildTripStory(base({ startDate: null, endDate: null }));
    expect(model.days).toEqual([]);
    expect(model.dateRangeLabel).toBeNull();
  });
});

describe('introduction and prompts', () => {
  it('uses the oldest undated trip entry, and an ordinary undated note is never the introduction', () => {
    const entries = [
      { id: 3, date: null, content: 'note', entryType: 'daily' },
      { id: 5, date: null, content: 'intro 2', entryType: 'trip' },
      { id: 4, date: null, content: 'intro 1', entryType: 'trip' },
      { id: 1, date: '2027-05-01', content: 'day', entryType: 'daily' },
    ];
    expect(pickIntroEntry(entries)?.id).toBe(4);
    expect(pickIntroEntry([{ id: 1, date: '2027-05-01', content: 'x' }])).toBeNull();
    expect(pickIntroEntry([{ id: 3, date: null, content: 'a note', entryType: 'daily' }])).toBeNull();
    const model = buildTripStory(
      base({
        journal: [
          { id: 3, title: 'Packing', content: 'a note', date: null, entryType: 'daily' },
          { id: 4, title: null, content: 'intro', date: null, entryType: 'trip' },
        ],
      })
    );
    expect(model.intro?.id).toBe(4);
    expect(model.notes.map((n) => n.id)).toEqual([3]);
  });

  it('prompts a thin story and stays quiet for a full one', () => {
    const thin = buildTripStory(base({ photos: [photo(1, '2027-05-02T12:00:00.000Z')] }));
    expect(buildStoryPrompts(thin).map((p) => p.kind)).toEqual(['intro', 'journal', 'stars']);
    const full = buildTripStory(
      base({
        journal: [
          { id: 1, title: null, content: 'Intro', date: null, entryType: 'trip' },
          { id: 2, title: null, content: 'Day', date: '2027-05-02' },
        ],
        photos: [photo(1, '2027-05-02T12:00:00.000Z', true)],
      })
    );
    expect(buildStoryPrompts(full)).toEqual([]);
  });

  it('does not say there are no photos when they could not be loaded', () => {
    const empty = buildTripStory(base({}));
    expect(buildStoryPrompts(empty).map((p) => p.kind)).toContain('photos');
    expect(buildStoryPrompts(empty, { photosUnavailable: true }).map((p) => p.kind)).not.toContain('photos');
    const thin = buildTripStory(base({ photos: [photo(1, '2027-05-02T12:00:00.000Z')] }));
    expect(buildStoryPrompts(thin, { photosUnavailable: true }).map((p) => p.kind)).not.toContain('stars');
  });
});

describe('public story privacy', () => {
  const trip: PublicTrip = {
    title: 'Portugal',
    description: null,
    startDate: '2027-05-01T00:00:00.000Z',
    endDate: '2027-05-02T00:00:00.000Z',
    timezone: 'Europe/Lisbon',
    tripType: null,
    tripTypeEmoji: null,
    locations: [
      { id: 1, name: 'Alfama', category: null, latitude: 38.71, longitude: -9.13, notes: 'secret note', excludeFromMap: false },
      { id: 2, name: 'Home base', category: null, latitude: 1, longitude: 2, notes: null, excludeFromMap: true },
    ],
    activities: [
      { id: 1, name: 'Walk', category: null, allDay: false, startTime: '2027-05-01T09:00:00.000Z', endTime: null, timezone: null, locationName: 'Alfama', notes: 'private' },
      { id: 2, name: 'Rest', category: null, allDay: false, startTime: '2027-05-01T14:00:00.000Z', endTime: null, timezone: null, locationName: 'Home base', notes: null },
    ],
    transportation: [],
    lodging: [],
    meals: [{ id: 1, restaurantName: 'A', dish: 'Soup', date: '2027-05-01', activityId: null, locationName: null }],
    journalEntries: [{ id: 1, title: 'Day one', content: 'Lovely.', date: '2027-05-01', entryType: 'daily', mood: 'happy' }],
    photos: [
      { id: 1, caption: null, takenAt: '2027-05-01T10:00:00.000Z', isFavorite: true, url: '/api/public/trips/t/photos/1/file', thumbnailUrl: '/api/public/trips/t/photos/1/thumbnail' },
    ],
  };

  it('uses payload fields only, leaves meals out and keeps hidden places off the map', () => {
    const model = buildPublicTripStory(trip, resolveTz);
    const day = model.days[0];
    expect(day.meals).toEqual([]);
    expect(day.places.map((p) => [p.name, p.latitude])).toEqual([
      ['Alfama', 38.71],
      ['Home base', null],
    ]);
    expect(day.photos[0].thumbnailPath).toBe('/api/public/trips/t/photos/1/thumbnail');
    const json = JSON.stringify(model);
    expect(json).not.toContain('secret note');
    expect(json).not.toContain('private');
  });
});
