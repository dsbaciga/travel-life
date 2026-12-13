import { describe, expect, it } from 'vitest';
import {
  buildPublicReplayKeyframes,
  buildReplayKeyframes,
  buildSegmentPolyline,
  interpolateReplayPoint,
  shortestEndLng,
} from '../routeReplay';
import type { ChronicleBlock } from '../dayChronicle';
import type { PublicTrip } from '../../services/share.service';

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
