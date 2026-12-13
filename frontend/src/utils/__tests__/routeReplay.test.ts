import { describe, expect, it } from 'vitest';
import {
  buildPublicReplayKeyframes,
  buildReplayKeyframes,
  buildSegmentPolyline,
  interpolateReplayPoint,
  shortestEndLng,
} from '../routeReplay';
import type { ChronicleBlock } from '../dayChronicle';
import type { PublicActivity, PublicLocation, PublicMeal, PublicTrip } from '../../services/share.service';

function makeBlock(overrides: Partial<ChronicleBlock> & { key: string }): ChronicleBlock {
  return {
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Stop',
    subtitle: null,
    notes: null,
    time: '2026-10-14T10:00:00Z',
    timezone: 'Asia/Tokyo',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    ...overrides,
  };
}

describe('buildReplayKeyframes', () => {
  it('orders stops across days chronologically and skips unmapped, repeating stays, and <50m duplicates', () => {
    const blocksByDay = new Map<string, ChronicleBlock[]>([
      [
        '2026-10-14',
        [
          makeBlock({
            key: 'a1',
            title: 'Tokyo Station',
            point: { latitude: 35.6812, longitude: 139.7671 },
            rating: 5,
          }),
          makeBlock({
            key: 'a1-dup',
            title: 'Coffee inside Tokyo Station',
            point: { latitude: 35.6813, longitude: 139.7672 }, // ~14m away -> deduped
          }),
          makeBlock({
            key: 'j1',
            entityType: 'journal',
            lens: 'journal',
            title: 'Reflection',
            point: { latitude: 35.68, longitude: 139.76 }, // journals skipped
          }),
          makeBlock({
            key: 't1',
            entityType: 'transportation',
            lens: 'logistics',
            title: 'Shinkansen to Kyoto',
            subtitle: 'Nozomi',
            point: { latitude: 35.6812, longitude: 139.7671 },
            endPoint: { latitude: 34.9858, longitude: 135.7588 },
            raw: {
              name: '',
              notes: null,
              cost: null,
              currency: null,
              start: '2026-10-14T12:00:00Z',
              transportType: 'train',
            },
          }),
        ],
      ],
      [
        '2026-10-15',
        [
          makeBlock({
            key: 'h-stay',
            entityType: 'lodging',
            lens: 'logistics',
            stayRole: 'staying',
            title: 'Hotel Kyoto',
            point: { latitude: 35.0, longitude: 135.76 }, // ongoing stay skipped
          }),
          makeBlock({
            key: 'a2',
            title: 'Fushimi Inari',
            point: { latitude: 34.9671, longitude: 135.7727 },
          }),
        ],
      ],
    ]);

    const frames = buildReplayKeyframes({
      days: ['2026-10-14', '2026-10-15'],
      blocksByDay,
      getDayLabel: (day) => (day === '2026-10-14' ? 'Day 1' : 'Day 2'),
      photosByDay: new Map([['2026-10-15', '/uploads/fushimi.jpg']]),
    });

    expect(frames).toHaveLength(3);
    expect(frames.map((f) => [f.index, f.dayLabel, f.title])).toEqual([
      [0, 'Day 1', 'Tokyo Station'],
      [1, 'Day 1', 'Shinkansen to Kyoto'],
      [2, 'Day 2', 'Fushimi Inari'],
    ]);
    expect(frames[0].rating).toBe(5);
    expect(frames[1].endLat).toBeCloseTo(34.9858, 4);
    expect(frames[1].transportType).toBe('train');
    expect(frames[2].photoUrl).toBe('/uploads/fushimi.jpg');
  });
});

describe('buildPublicReplayKeyframes', () => {
  it('builds replay stops strictly from public fields without private ratings', () => {
    const publicTrip: PublicTrip = {
      title: 'Japan Highlights',
      description: null,
      startDate: '2026-10-14',
      endDate: '2026-10-16',
      timezone: 'Asia/Tokyo',
      tripType: null,
      tripTypeEmoji: null,
      locations: [
        {
          id: 1,
          name: 'Senso-ji',
          category: 'Temple',
          latitude: 35.7148,
          longitude: 139.7967,
          notes: null,
          excludeFromMap: false,
          city: 'Tokyo',
        },
        {
          id: 2,
          name: 'Arashiyama',
          category: 'Park',
          latitude: 35.0094,
          longitude: 135.6668,
          notes: null,
          excludeFromMap: false,
          city: 'Kyoto',
        },
      ],
      activities: [
        {
          id: 10,
          name: 'Morning Shrine',
          category: 'Culture',
          allDay: false,
          startTime: '2026-10-14T01:00:00Z',
          endTime: null,
          timezone: 'Asia/Tokyo',
          locationName: 'Senso-ji',
          notes: null,
        },
        {
          id: 11,
          name: 'Bamboo Grove',
          category: 'Nature',
          allDay: false,
          startTime: '2026-10-15T01:00:00Z',
          endTime: null,
          timezone: 'Asia/Tokyo',
          locationName: 'Arashiyama',
          notes: null,
        },
      ],
      transportation: [],
      lodging: [],
      journalEntries: [],
      photos: [
        {
          id: 99,
          caption: 'Torii',
          takenAt: '2026-10-15T02:00:00Z',
          isFavorite: true,
          url: '/api/public/photos/99',
          thumbnailUrl: '/api/public/photos/99/thumb',
        },
      ],
    };

    const frames = buildPublicReplayKeyframes(publicTrip);
    expect(frames).toHaveLength(2);
    expect(frames[0]).toMatchObject({ title: 'Morning Shrine', dayLabel: 'Day 1', rating: null });
    expect(frames[1]).toMatchObject({
      title: 'Bamboo Grove',
      dayLabel: 'Day 2',
      photoUrl: '/api/public/photos/99/thumb',
      rating: null,
    });
  });
});

function place(id: number, name: string, latitude: number, longitude: number, extra: Partial<PublicLocation> = {}): PublicLocation {
  return { id, name, category: null, latitude, longitude, notes: null, excludeFromMap: false, ...extra };
}

function activity(
  id: number,
  name: string,
  startTime: string | null,
  locationId: number | null | undefined,
  extra: Partial<PublicActivity> = {}
): PublicActivity {
  return {
    id,
    name,
    category: null,
    allDay: false,
    startTime,
    endTime: null,
    timezone: null,
    locationName: null,
    ...(locationId !== undefined ? { locationId } : {}),
    notes: null,
    ...extra,
  };
}

function meal(id: number, name: string, date: string | null, activityId: number | null, locationId: number): PublicMeal {
  return { id, restaurantName: name, dish: '', date, activityId, locationName: null, locationId };
}

function tripOf(overrides: Partial<PublicTrip>): PublicTrip {
  return {
    title: 'Trip',
    description: null,
    startDate: '2026-07-01',
    endDate: '2026-07-10',
    timezone: 'America/Los_Angeles',
    tripType: null,
    tripTypeEmoji: null,
    locations: [],
    activities: [],
    transportation: [],
    lodging: [],
    journalEntries: [],
    photos: [],
    ...overrides,
  };
}

const titles = (frames: { title: string }[]) => frames.map((f) => f.title);

describe('buildPublicReplayKeyframes: places by id', () => {
  it('keeps two same-named places apart', () => {
    const trip = tripOf({
      locations: [place(1, 'Cafe', 10, 10), place(2, 'Cafe', 50, 50), place(3, 'Museum', 30, 30)],
      activities: [
        activity(1, 'Second cafe', '2026-07-02T17:00:00Z', 2, { locationName: 'Cafe' }),
        activity(2, 'Museum visit', '2026-07-02T19:00:00Z', 3, { locationName: 'Museum' }),
      ],
    });
    const frames = buildPublicReplayKeyframes(trip);
    expect(frames[0]).toMatchObject({ title: 'Second cafe', lat: 50, lng: 50 });
  });

  it('gives a hidden place no stop and never borrows a same-named visible place', () => {
    const trip = tripOf({
      locations: [
        place(1, 'Home', 10, 10),
        place(2, 'Home', 80, 80, { excludeFromMap: true }),
        place(3, 'Museum', 30, 30),
        place(4, 'Park', 40, 40),
      ],
      activities: [
        activity(1, 'Hidden visit', '2026-07-02T17:00:00Z', 2, { locationName: 'Home' }),
        activity(2, 'Museum visit', '2026-07-02T19:00:00Z', 3),
        activity(3, 'Park visit', '2026-07-02T21:00:00Z', 4),
      ],
    });
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual(['Museum visit', 'Park visit']);
  });

  it('gives an unlinked item (null id) no stop even when its name matches a place', () => {
    const trip = tripOf({
      locations: [place(1, 'Museum', 30, 30), place(2, 'Park', 40, 40)],
      activities: [
        activity(1, 'Unlinked', '2026-07-02T17:00:00Z', null, { locationName: 'Museum' }),
        activity(2, 'Museum visit', '2026-07-02T19:00:00Z', 1),
        activity(3, 'Park visit', '2026-07-02T21:00:00Z', 2),
      ],
    });
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual(['Museum visit', 'Park visit']);
  });

  it('still matches by name for an older cached payload without ids', () => {
    const trip = tripOf({
      locations: [place(1, 'Museum', 30, 30), place(2, 'Park', 40, 40)],
      activities: [
        activity(1, 'Museum visit', '2026-07-02T19:00:00Z', undefined, { locationName: 'Museum' }),
        activity(2, 'Park visit', '2026-07-02T21:00:00Z', undefined, { locationName: 'park' }),
      ],
    });
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual(['Museum visit', 'Park visit']);
  });

  it('resolves transport ends by id and uses only the visible end of a leg', () => {
    const base = {
      id: 1,
      type: 'train',
      scheduledStart: '2026-07-02T17:00:00Z',
      scheduledEnd: null,
      startTimezone: null,
      endTimezone: null,
      from: 'Hub',
      to: 'Hub',
    };
    const trip = tripOf({
      locations: [
        place(1, 'Hub', 10, 10),
        place(2, 'Hub', 20, 20),
        place(3, 'Hidden hub', 60, 60, { excludeFromMap: true }),
        place(4, 'Park', 40, 40),
        place(5, 'Hub', 25, 25),
      ],
      transportation: [
        { ...base, id: 1, fromLocationId: 1, toLocationId: 2 },
        { ...base, id: 2, scheduledStart: '2026-07-02T20:00:00Z', fromLocationId: 3, toLocationId: 5 },
      ],
      activities: [activity(1, 'Park visit', '2026-07-03T19:00:00Z', 4)],
    });
    const frames = buildPublicReplayKeyframes(trip);
    expect(frames[0]).toMatchObject({ lat: 10, lng: 10, endLat: 20, endLng: 20 });
    // The hidden start is dropped: the leg becomes a single stop at the visible end.
    expect(frames[1]).toMatchObject({ lat: 25, lng: 25 });
    expect(frames[1].endLat).toBeUndefined();
  });
});

describe('buildPublicReplayKeyframes: meals and ordering', () => {
  const locations = [place(1, 'A', 10, 10), place(2, 'B', 20, 20), place(3, 'C', 30, 30), place(4, 'D', 40, 40)];

  it('puts a meal with no date on its linked activity day, right after that activity', () => {
    const trip = tripOf({
      locations,
      activities: [
        activity(1, 'Tour', '2026-07-02T19:00:00Z', 1),
        activity(2, 'Evening walk', '2026-07-03T02:00:00Z', 3),
      ],
      meals: [meal(1, 'Lunch', null, 1, 2)],
    });
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual(['Tour', 'Lunch', 'Evening walk']);
  });

  it('skips a dateless meal whose activity has no day', () => {
    const trip = tripOf({
      locations,
      activities: [
        activity(1, 'Tour', '2026-07-02T19:00:00Z', 1),
        activity(2, 'Walk', '2026-07-02T21:00:00Z', 3),
        activity(3, 'Undated', null, 1),
      ],
      meals: [meal(1, 'Lost lunch', null, 3, 2), meal(2, 'Orphan', null, null, 2)],
    });
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual(['Tour', 'Walk']);
  });

  it('orders an untimed meal after the real events of its day in Los Angeles (not at 4 AM)', () => {
    const trip = tripOf({
      timezone: 'America/Los_Angeles',
      locations,
      activities: [
        activity(1, 'Afternoon tour', '2026-07-02T20:00:00Z', 1),
        activity(2, 'Evening show', '2026-07-03T03:00:00Z', 3),
        activity(3, 'Next day', '2026-07-03T19:00:00Z', 4),
      ],
      meals: [meal(1, 'Dinner', '2026-07-02', null, 2)],
    });
    // 12:00Z would have put Dinner (5 AM in Los Angeles) before the tour.
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual([
      'Afternoon tour',
      'Evening show',
      'Dinner',
      'Next day',
    ]);
  });

  it('keeps day-first order in Auckland, across the date line from Los Angeles', () => {
    const trip = tripOf({
      timezone: 'Pacific/Auckland',
      locations,
      activities: [
        // 2026-07-03 08:30 and 19:00 in Auckland.
        activity(1, 'NZ breakfast', '2026-07-02T20:30:00Z', 1),
        activity(2, 'NZ dinner', '2026-07-03T07:00:00Z', 3),
        // Auckland 2026-07-04 01:00: the next calendar day.
        activity(3, 'NZ late', '2026-07-03T13:00:00Z', 4),
      ],
      transportation: [
        {
          id: 1,
          type: 'flight',
          scheduledStart: '2026-07-02T05:00:00Z', // 2026-07-01 22:00 in Los Angeles
          scheduledEnd: null,
          startTimezone: 'America/Los_Angeles',
          endTimezone: 'Pacific/Auckland',
          from: 'A',
          to: 'B',
          fromLocationId: 1,
          toLocationId: 2,
        },
      ],
      meals: [meal(1, 'NZ lunch', '2026-07-03', null, 2)],
    });
    expect(titles(buildPublicReplayKeyframes(trip))).toEqual([
      'A → B',
      'NZ breakfast',
      'NZ dinner',
      'NZ lunch',
      'NZ late',
    ]);
  });

  it('files fallback stops by the trip calendar day of firstDate, not the UTC day', () => {
    const trip = tripOf({
      timezone: 'America/Los_Angeles',
      locations: [
        place(1, 'A', 10, 10, { firstDate: '2026-07-03T03:30:00.000Z' }), // 20:30 on 2 July in LA
        place(2, 'B', 20, 20, { firstDate: '2026-07-04T19:00:00.000Z' }),
      ],
    });
    const frames = buildPublicReplayKeyframes(trip);
    expect(frames.map((f) => f.dayKey)).toEqual(['2026-07-02', '2026-07-04']);
  });
});

describe('buildReplayKeyframes: hidden points', () => {
  const baseArgs = (blocks: ChronicleBlock[]) => ({
    days: ['2026-10-14'],
    blocksByDay: new Map([['2026-10-14', blocks]]),
    getDayLabel: () => 'Day 1',
  });

  it('skips a stop whose place is hidden from the map', () => {
    const frames = buildReplayKeyframes(
      baseArgs([
        makeBlock({ key: 'a', title: 'Hidden', point: { latitude: 1, longitude: 1 }, pointHidden: true }),
        makeBlock({ key: 'b', title: 'Shown', point: { latitude: 5, longitude: 5 } }),
      ])
    );
    expect(titles(frames)).toEqual(['Shown']);
  });

  it('uses only the visible end of a transport leg', () => {
    const frames = buildReplayKeyframes(
      baseArgs([
        makeBlock({
          key: 'leg',
          entityType: 'transportation',
          title: 'Leg',
          point: { latitude: 1, longitude: 1 },
          endPoint: { latitude: 9, longitude: 9 },
          pointHidden: true,
        }),
      ])
    );
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ lat: 9, lng: 9 });
    expect(frames[0].endLat).toBeUndefined();

    const endHidden = buildReplayKeyframes(
      baseArgs([
        makeBlock({
          key: 'leg2',
          entityType: 'transportation',
          title: 'Leg',
          point: { latitude: 1, longitude: 1 },
          endPoint: { latitude: 9, longitude: 9 },
          endPointHidden: true,
        }),
      ])
    );
    expect(endHidden[0]).toMatchObject({ lat: 1, lng: 1 });
    expect(endHidden[0].endLat).toBeUndefined();
  });
});

describe('flight arcs', () => {
  it('bows toward the south pole in the southern hemisphere', () => {
    const from: [number, number] = [-33.9, 151.2];
    const to: [number, number] = [-41.3, 174.8];
    const linear = interpolateReplayPoint(from, to, 0.5, false);
    expect(interpolateReplayPoint(from, to, 0.5, true)[0]).toBeLessThan(linear[0]);
  });

  it('bows toward the north pole in the northern hemisphere', () => {
    const from: [number, number] = [35.7, 139.8];
    const to: [number, number] = [40.7, -74];
    const linear = interpolateReplayPoint(from, to, 0.5, false);
    expect(interpolateReplayPoint(from, to, 0.5, true)[0]).toBeGreaterThan(linear[0]);
  });

  it('never pushes the arc past the map latitude limit on high-latitude flights', () => {
    for (const [from, to] of [
      [[80, 0], [80, 170]],
      [[-80, 0], [-80, 170]],
    ] as [[number, number], [number, number]][]) {
      for (const [lat] of buildSegmentPolyline(from, to, true)) {
        expect(Math.abs(lat)).toBeLessThanOrEqual(85);
      }
    }
  });
});

describe('interpolateReplayPoint & buildSegmentPolyline', () => {
  it('interpolates linearly when curved is false', () => {
    const mid = interpolateReplayPoint([35.0, 135.0], [37.0, 139.0], 0.5, false);
    expect(mid[0]).toBeCloseTo(36.0, 6);
    expect(mid[1]).toBeCloseTo(137.0, 6);
    expect(buildSegmentPolyline([35.0, 135.0], [37.0, 139.0], false)).toEqual([
      [35.0, 135.0],
      [37.0, 139.0],
    ]);
  });

  it('curves midpoint away from the straight chord when curved is true (flight)', () => {
    const linearMid = interpolateReplayPoint([35.68, 139.77], [40.71, -74.01], 0.5, false);
    const arcMid = interpolateReplayPoint([35.68, 139.77], [40.71, -74.01], 0.5, true);
    expect(arcMid[0]).toBeGreaterThan(linearMid[0]);
    const pts = buildSegmentPolyline([35.68, 139.77], [40.71, -74.01], true, 16);
    expect(pts).toHaveLength(17);
    expect(pts[0]).toEqual([35.68, 139.77]);
    expect(pts[16][0]).toBeCloseTo(40.71, 6);
    expect(Math.abs(pts[16][1] - pts[0][1])).toBeLessThanOrEqual(180);
    expect((((pts[16][1] + 180) % 360) + 360) % 360 - 180).toBeCloseTo(-74.01, 6);
  });

  it('crosses the Pacific antimeridian smoothly from Tokyo to San Francisco', () => {
    const tokyo: [number, number] = [35.68, 139.77];
    const sf: [number, number] = [37.77, -122.42];

    const pts = buildSegmentPolyline(tokyo, sf, true, 24);
    expect(pts).toHaveLength(25);
    const lngs = pts.map((p) => p[1]);
    expect(Math.max(...lngs) - Math.min(...lngs)).toBeLessThan(180);
    expect(pts[pts.length - 1][1]).toBeCloseTo(237.58, 2);

    for (let i = 1; i < pts.length; i++) {
      expect(pts[i][1]).toBeGreaterThan(pts[i - 1][1]);
      expect(Math.abs(pts[i][1] - pts[i - 1][1])).toBeLessThan(15);
    }

    const linearMid = interpolateReplayPoint(tokyo, sf, 0.5, false);
    expect(linearMid[1]).toBeCloseTo(188.675, 3);
    const linearPoly = buildSegmentPolyline(tokyo, sf, false);
    expect(Math.abs(linearPoly[1][1] - linearPoly[0][1])).toBeLessThan(180);
  });

  it('crosses the Pacific antimeridian smoothly in reverse (San Francisco to Tokyo) and normalizes >360 shifts', () => {
    const sf: [number, number] = [37.77, -122.42];
    const tokyo: [number, number] = [35.68, 139.77];

    const pts = buildSegmentPolyline(sf, tokyo, true, 24);
    const lngs = pts.map((p) => p[1]);
    expect(Math.max(...lngs) - Math.min(...lngs)).toBeLessThan(180);
    expect(pts[pts.length - 1][1]).toBeCloseTo(-220.23, 2);

    for (let i = 1; i < pts.length; i++) {
      expect(pts[i][1]).toBeLessThan(pts[i - 1][1]);
      expect(Math.abs(pts[i][1] - pts[i - 1][1])).toBeLessThan(15);
    }

    expect(shortestEndLng(139.77, -122.42 - 360)).toBeCloseTo(237.58, 6);
  });
});
