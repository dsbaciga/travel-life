/**
 * Track route tests
 *
 * - TRR-001: poor-accuracy fixes are dropped and counted; fixes without accuracy are kept
 * - TRR-002: the trail splits at a long gap between distant fixes, not between near ones
 * - TRR-003: an impossible jump splits the trail
 * - TRR-004: Douglas-Peucker keeps corners and drops collinear points
 * - TRR-005: a dense day shrinks and respects maxPoints
 * - TRR-006: coverage counts continuous time only
 */
import { describe, it, expect } from '@jest/globals';
import {
  buildRoute,
  cleanTrackPoints,
  coverageFraction,
  simplifyDouglasPeucker,
  splitIntoSegments,
  type RawTrackPoint,
} from '../trackRoute';

const T0 = Date.UTC(2027, 2, 14, 9, 0, 0);
const MIN = 60_000;
// ~111 m per 0.001 degree of latitude.
const pt = (minute: number, lat: number, lng = 10, accuracy?: number): RawTrackPoint => ({
  latitude: lat,
  longitude: lng,
  recordedAt: new Date(T0 + minute * MIN),
  accuracy,
});

describe('trackRoute', () => {
  it('TRR-001 drops poor accuracy but keeps unknown accuracy', () => {
    const { points, droppedPoor } = cleanTrackPoints([pt(0, 1, 10, 500), pt(1, 1.001, 10, 20), pt(2, 1.002, 10)]);
    expect(points).toHaveLength(2);
    expect(droppedPoor).toBe(1);
  });

  it('TRR-001 drops invalid coordinates and duplicate timestamps, and sorts', () => {
    const { points } = cleanTrackPoints([pt(5, 1.003), pt(1, 1.001), pt(1, 1.0011), pt(2, 95)]);
    expect(points.map((p) => p.t)).toEqual([T0 + MIN, T0 + 5 * MIN]);
  });

  it('TRR-002 splits at a long gap between distant fixes', () => {
    const { points } = cleanTrackPoints([pt(0, 1), pt(1, 1.001), pt(60, 1.05), pt(61, 1.051)]);
    expect(splitIntoSegments(points)).toHaveLength(2);
  });

  it('TRR-002 does not split a long gap where the phone stayed put', () => {
    const { points } = cleanTrackPoints([pt(0, 1), pt(1, 1.0005), pt(90, 1.0005), pt(91, 1.001)]);
    expect(splitIntoSegments(points)).toHaveLength(1);
  });

  it('TRR-003 splits at an impossible jump and drops a lone glitch fix', () => {
    const { points } = cleanTrackPoints([pt(0, 1), pt(1, 1.001), pt(2, 5), pt(3, 1.002), pt(4, 1.003)]);
    const segments = splitIntoSegments(points);
    expect(segments.every((s) => s.length >= 2)).toBe(true);
    expect(segments.flat().some((p) => p.latitude === 5)).toBe(false);
  });

  it('TRR-004 keeps a corner and drops points on a straight line', () => {
    const line = [
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 0.001 },
      { latitude: 0, longitude: 0.002 },
      { latitude: 0.002, longitude: 0.002 },
    ];
    const out = simplifyDouglasPeucker(line, 10);
    expect(out).toHaveLength(3);
    expect(out[1]).toEqual({ latitude: 0, longitude: 0.002 });
  });

  it('TRR-005 shrinks a dense wiggly day and honours maxPoints', () => {
    const raw: RawTrackPoint[] = [];
    for (let i = 0; i < 4000; i++) {
      raw.push(pt(i * 0.2, 1 + i * 0.00005, 10 + Math.sin(i / 20) * 0.0005));
    }
    const route = buildRoute(raw, { maxPoints: 200 });
    expect(route.rawPointCount).toBe(4000);
    expect(route.pointCount).toBeLessThanOrEqual(200);
    expect(route.pointCount).toBeGreaterThan(1);
    expect(route.distanceMeters).toBeGreaterThan(20_000);
    expect(route.segments[0][0]).toHaveLength(2);
  });

  it('TRR-005 an empty or single-fix day has no segments', () => {
    expect(buildRoute([]).segments).toEqual([]);
    expect(buildRoute([pt(0, 1)]).segments).toEqual([]);
  });

  it('TRR-006 coverage counts only continuous time', () => {
    const { points } = cleanTrackPoints([pt(0, 1), pt(10, 1.001), pt(20, 1.002), pt(120, 1.1), pt(130, 1.101)]);
    const from = T0;
    const to = T0 + 200 * MIN;
    // 0-20 and 120-130 are continuous: 30 of 200 minutes.
    expect(coverageFraction(points, from, to)).toBeCloseTo(0.15, 2);
    expect(coverageFraction([], from, to)).toBe(0);
  });
});
