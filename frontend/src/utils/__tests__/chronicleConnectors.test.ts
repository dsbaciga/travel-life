import { describe, expect, it } from 'vitest';
import { buildBlockConnectors, formatGapMinutes } from '../chronicleConnectors';
import { findNowLinePosition } from '../chronicleNextUp';
import type { ChronicleBlock } from '../dayChronicle';

function makeBlock(overrides: Partial<ChronicleBlock> & { key: string }): ChronicleBlock {
  return {
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Test',
    subtitle: null,
    notes: null,
    time: '2026-10-14T09:00:00Z',
    timezone: 'UTC',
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

describe('formatGapMinutes', () => {
  it('formats minutes and hours cleanly', () => {
    expect(formatGapMinutes(15)).toBe('15m');
    expect(formatGapMinutes(60)).toBe('1h');
    expect(formatGapMinutes(135)).toBe('2h 15m');
  });
});

describe('buildBlockConnectors', () => {
  it('computes free gap and walking distance between consecutive blocks', () => {
    const a = makeBlock({
      key: 'a',
      time: '2026-10-14T09:00:00Z',
      raw: { name: 'A', notes: null, cost: null, currency: null, start: '2026-10-14T09:00:00Z', endTime: '2026-10-14T10:00:00Z' },
      point: { latitude: 35.0116, longitude: 135.7681 },
    });
    const b = makeBlock({
      key: 'b',
      time: '2026-10-14T11:30:00Z',
      point: { latitude: 35.0180, longitude: 135.7681 }, // ~0.71 km north
    });
    const [conn] = buildBlockConnectors([a, b]);
    expect(conn).not.toBeNull();
    expect(conn!.gapMinutes).toBe(90);
    expect(conn!.mode).toBe('walking');
    expect(conn!.isTight).toBe(false);
    expect(conn!.distanceKm).toBeGreaterThan(0.5);
  });

  it('flags a tight transfer when gap is shorter than estimated travel time', () => {
    const a = makeBlock({
      key: 'a',
      time: '2026-10-14T09:00:00Z',
      raw: { name: 'A', notes: null, cost: null, currency: null, start: '2026-10-14T09:00:00Z', endTime: '2026-10-14T10:00:00Z' },
      point: { latitude: 35.0116, longitude: 135.7681 },
    });
    const b = makeBlock({
      key: 'b',
      time: '2026-10-14T10:05:00Z',
      point: { latitude: 35.0800, longitude: 135.7681 }, // ~7.6 km away -> ~20m drive
    });
    const [conn] = buildBlockConnectors([a, b]);
    expect(conn).not.toBeNull();
    expect(conn!.gapMinutes).toBe(5);
    expect(conn!.mode).toBe('driving');
    expect(conn!.isTight).toBe(true);
  });

  it('returns null when there is no distance and gap is small or overlapping', () => {
    const a = makeBlock({
      key: 'a',
      time: '2026-10-14T09:00:00Z',
      raw: { name: 'A', notes: null, cost: null, currency: null, start: '2026-10-14T09:00:00Z', endTime: '2026-10-14T10:30:00Z' },
    });
    const b = makeBlock({
      key: 'b',
      time: '2026-10-14T10:00:00Z', // overlaps
    });
    const [conn] = buildBlockConnectors([a, b]);
    expect(conn).toBeNull();
  });
});

describe('findNowLinePosition', () => {
  it('places the Now-Line between completed and upcoming blocks on today', () => {
    const a = makeBlock({
      key: 'a',
      time: '2026-10-14T09:00:00Z',
      raw: { name: 'A', notes: null, cost: null, currency: null, start: '2026-10-14T09:00:00Z', endTime: '2026-10-14T10:00:00Z' },
    });
    const b = makeBlock({
      key: 'b',
      time: '2026-10-14T13:00:00Z',
      raw: { name: 'B', notes: null, cost: null, currency: null, start: '2026-10-14T13:00:00Z', endTime: '2026-10-14T14:00:00Z' },
    });
    const pos = findNowLinePosition([a, b], Date.parse('2026-10-14T11:00:00Z'), true);
    expect(pos.insertBeforeIndex).toBe(1);
    expect(pos.completedKeys.has('a')).toBe(true);
    expect(pos.completedKeys.has('b')).toBe(false);
  });

  it('returns null index when not today', () => {
    const a = makeBlock({ key: 'a', time: '2026-10-14T09:00:00Z' });
    const pos = findNowLinePosition([a], Date.parse('2026-10-14T11:00:00Z'), false);
    expect(pos.insertBeforeIndex).toBeNull();
    expect(pos.completedKeys.size).toBe(0);
  });
});
