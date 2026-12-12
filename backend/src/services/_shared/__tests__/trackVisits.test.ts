/**
 * Track visit detection tests
 *
 * - TRV-001: an item the well-covered trail never came near is "skipped"
 * - TRV-002: an item the trail passed between two fixes is not skipped
 * - TRV-003: poor or partial coverage yields no skipped items
 * - TRV-004: a timed item whose own window has no coverage is not judged
 * - TRV-005: a 30+ minute stop matching nothing is reported
 * - TRV-006: stops at a known place, lodging or transport hub are ignored
 * - TRV-007: short stops, night stops and stops across a hole are ignored
 * - TRV-008: a silent day (app killed, resumed at the hotel) says nothing; a real lunch and an app killed mid-day are judged safely
 */
import { describe, it, expect } from '@jest/globals';
import { detectVisits, type DayWindow } from '../trackVisits';
import type { RawTrackPoint } from '../trackRoute';

const MIN = 60_000;
const DAY0 = Date.UTC(2027, 2, 14, 0, 0, 0);
const at = (h: number, m = 0) => DAY0 + (h * 60 + m) * MIN;
const window: DayWindow = {
  dayStartMs: at(0),
  dayEndMs: at(24),
  awakeStartMs: at(6),
  awakeEndMs: at(22),
  coverageStartMs: at(8),
  coverageEndMs: at(20),
};
const fix = (ms: number, lat: number, lng: number, accuracy = 10): RawTrackPoint => ({
  latitude: lat,
  longitude: lng,
  recordedAt: new Date(ms),
  accuracy,
});

/** A walk north along lng 10 from 08:00 to 20:00, one fix every 10 minutes (about 0.0009 deg = 100 m each). */
const fullDayWalk = (): RawTrackPoint[] => {
  const out: RawTrackPoint[] = [];
  for (let i = 0; i <= 72; i++) out.push(fix(at(8) + i * 10 * MIN, 48 + i * 0.0009, 10));
  return out;
};

const base = { window, knownPlaces: [], ignorePlaces: [] };

describe('detectVisits', () => {
  it('TRV-001 flags an item far from a well-covered trail', () => {
    const r = detectVisits({
      ...base,
      points: fullDayWalk(),
      items: [{ id: 1, name: 'Museum', latitude: 48.03, longitude: 10.05, startMs: null, endMs: null }],
    });
    expect(r.coverage.good).toBe(true);
    expect(r.skipped).toEqual([{ id: 1, name: 'Museum' }]);
  });

  it('TRV-002 does not flag an item the trail passed between fixes', () => {
    const r = detectVisits({
      ...base,
      points: fullDayWalk(),
      items: [{ id: 2, name: 'Fountain', latitude: 48.0302, longitude: 10.0008, startMs: null, endMs: null }],
    });
    expect(r.skipped).toEqual([]);
  });

  it('TRV-003 partial coverage yields nothing', () => {
    const half = fullDayWalk().slice(0, 30);
    const r = detectVisits({
      ...base,
      points: half,
      items: [{ id: 1, name: 'Museum', latitude: 48.5, longitude: 10.5, startMs: null, endMs: null }],
    });
    expect(r.coverage.good).toBe(false);
    expect(r.skipped).toEqual([]);
  });

  it('TRV-003 poor-accuracy fixes do not count as coverage', () => {
    const poor = fullDayWalk().map((p) => ({ ...p, accuracy: 900 }));
    const r = detectVisits({
      ...base,
      points: poor,
      items: [{ id: 1, name: 'Museum', latitude: 48.5, longitude: 10.5, startMs: null, endMs: null }],
    });
    expect(r.coverage.fraction).toBe(0);
    expect(r.skipped).toEqual([]);
  });

  it('TRV-003 no points at all yields nothing', () => {
    const r = detectVisits({
      ...base,
      points: [],
      items: [{ id: 1, name: 'Museum', latitude: 48.5, longitude: 10.5, startMs: null, endMs: null }],
    });
    expect(r).toEqual({ coverage: { fraction: 0, good: false }, skipped: [], stops: [] });
  });

  it('TRV-004 a timed item in a hole of the trail is not judged', () => {
    const pts = fullDayWalk().filter((p) => {
      const t = new Date(p.recordedAt as Date).getTime();
      // Remove 13:00-14:30 (a hole of 90 minutes, about 12% of the window): coverage of the day stays good.
      return t < at(13) || t > at(14, 30);
    });
    const r = detectVisits({
      ...base,
      points: pts,
      items: [{ id: 3, name: 'Lunch', latitude: 48.5, longitude: 10.5, startMs: at(13, 30), endMs: at(14), }],
    });
    expect(r.coverage.good).toBe(true);
    expect(r.skipped).toEqual([]);
  });

  it('TRV-001 a timed item inside well-covered time is judged', () => {
    const r = detectVisits({
      ...base,
      points: fullDayWalk(),
      items: [{ id: 4, name: 'Tour', latitude: 48.5, longitude: 10.5, startMs: at(11), endMs: at(12) }],
    });
    expect(r.skipped).toEqual([{ id: 4, name: 'Tour' }]);
  });

  const stay = (lat: number, startH: number, endH: number): RawTrackPoint[] => [
    fix(at(startH), lat, 10.2),
    fix(at(endH), lat + 0.0003, 10.2),
  ];
  const around = (lat: number): RawTrackPoint[] => [
    fix(at(8), lat - 0.01, 10.2),
    fix(at(8, 15), lat - 0.005, 10.2),
    fix(at(8, 30), lat - 0.0003, 10.2),
    ...stay(lat, 9, 10, ),
    fix(at(10, 15), lat + 0.01, 10.2),
  ];

  it('TRV-005 reports a long stop that matches nothing', () => {
    const r = detectVisits({ ...base, points: around(30), items: [] });
    expect(r.stops).toHaveLength(1);
    expect(r.stops[0].durationMinutes).toBeGreaterThanOrEqual(60);
    expect(r.stops[0].latitude).toBeCloseTo(30, 2);
  });

  it('TRV-006 ignores a stop at a known place, lodging or station', () => {
    const point = { latitude: 30.00015, longitude: 10.2 };
    expect(detectVisits({ ...base, points: around(30), items: [], knownPlaces: [point] }).stops).toEqual([]);
    expect(detectVisits({ ...base, points: around(30), items: [], ignorePlaces: [point] }).stops).toEqual([]);
  });

  it('TRV-006 does not call an item skipped when it sits at the lodging', () => {
    const hotel = { latitude: 48.5, longitude: 10.5 };
    const r = detectVisits({
      ...base,
      points: fullDayWalk(),
      ignorePlaces: [hotel],
      items: [{ id: 5, name: 'Hotel breakfast', ...hotel, startMs: null, endMs: null }],
    });
    expect(r.skipped).toEqual([]);
  });

  it('TRV-007 ignores a stop under 30 minutes', () => {
    const pts = [fix(at(9), 30, 10.2), fix(at(9, 20), 30.0003, 10.2), fix(at(9, 40), 30.01, 10.2)];
    expect(detectVisits({ ...base, points: pts, items: [] }).stops).toEqual([]);
  });

  it('TRV-007 ignores night stops', () => {
    const pts = [fix(at(1), 30, 10.2), fix(at(4), 30.0003, 10.2), fix(at(5, 30), 30.0002, 10.2)];
    expect(detectVisits({ ...base, points: pts, items: [] }).stops).toEqual([]);
  });

  it('TRV-007 clips a stop that runs into the night to the awake hours', () => {
    const pts = [fix(at(21, 40), 30, 10.2), fix(at(23, 30), 30.0003, 10.2)];
    expect(detectVisits({ ...base, points: pts, items: [] }).stops).toEqual([]);
  });

  it('TRV-007 a long gap between two fixes that are far apart is not a stop', () => {
    const pts = [fix(at(9), 30, 10.2), fix(at(11), 30.2, 10.2)];
    expect(detectVisits({ ...base, points: pts, items: [] }).stops).toEqual([]);
  });

  describe('silent gaps are not evidence (TRV-008)', () => {
    const items = [
      { id: 1, name: 'Museum', latitude: 48.02, longitude: 10.05, startMs: null, endMs: null },
      { id: 2, name: 'Market', latitude: 48.03, longitude: 10.06, startMs: null, endMs: null },
      { id: 3, name: 'Tower', latitude: 48.04, longitude: 10.07, startMs: at(13), endMs: at(14) },
    ];

    it('hotel at 08:00, app killed, resumed at the hotel at 20:00: nothing is skipped or a stop', () => {
      const pts = [fix(at(8), 48, 10), fix(at(8, 5), 48.0002, 10), fix(at(20), 48.0001, 10), fix(at(20, 5), 48.0002, 10)];
      const r = detectVisits({ ...base, points: pts, items });
      expect(r.coverage.good).toBe(false);
      expect(r.skipped).toEqual([]);
      expect(r.stops).toEqual([]);
    });

    it('a long real lunch with normal fixes around it keeps the day judged, and the lunch is a stop', () => {
      const pts: RawTrackPoint[] = [];
      // Walk 08:00-12:00 (10 min fixes), sit still 12:00-13:20 with no fixes, walk again 13:20-20:00.
      for (let i = 0; i <= 24; i++) pts.push(fix(at(8) + i * 10 * MIN, 48 + i * 0.0009, 10.2));
      const lat = 48 + 24 * 0.0009;
      for (let i = 0; i <= 40; i++) pts.push(fix(at(13, 20) + i * 10 * MIN, lat + 0.0002 + i * 0.0009, 10.2));
      const r = detectVisits({ ...base, points: pts, items: [] });
      expect(r.stops).toHaveLength(1);
      expect(r.stops[0].durationMinutes).toBe(80);
      // The 80 minute silence is not covered, but it is not a hole big enough to matter to timed items elsewhere.
      expect(r.coverage.fraction).toBeLessThan(1);
    });

    it('an app killed for 2 hours mid-day: untimed items are not judged, timed ones outside the hole are', () => {
      const pts: RawTrackPoint[] = [];
      for (let i = 0; i <= 72; i++) {
        const t = at(8) + i * 10 * MIN;
        if (t > at(12) && t < at(14)) continue; // killed 12:00-14:00 (the user stood at 48.02,10.2... somewhere)
        pts.push(fix(t, 48 + i * 0.0001, 10));
      }
      const r = detectVisits({ ...base, points: pts, items });
      expect(r.coverage.good).toBe(true); // 10 of 12 hours covered
      expect(r.skipped.map((s) => s.id)).not.toContain(1); // untimed: could have been visited in the hole
      expect(r.skipped.map((s) => s.id)).not.toContain(2);
      expect(r.skipped.map((s) => s.id)).not.toContain(3); // timed inside the hole: own window uncovered
    });

    it('a stop bridged only by a 4 hour silence is not reported', () => {
      const pts = [fix(at(9), 30, 10.2), fix(at(13), 30.0003, 10.2)];
      expect(detectVisits({ ...base, points: pts, items: [] }).stops).toEqual([]);
    });
  });
});
