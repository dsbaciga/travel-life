import { haversineMeters, type LatLng } from './vendored/geo';

/**
 * Pure helpers that turn raw GPS breadcrumbs into something a map can draw:
 * drop poor fixes, split the trail where the phone stopped reporting or jumped,
 * and simplify each piece with Douglas-Peucker.
 *
 * The phone records on a 25 m distance filter, so a quiet stretch (sitting at
 * lunch) produces no points at all. A long time gap between two fixes that are
 * close together is therefore a dwell, not a hole; a long gap between two fixes
 * that are far apart is a hole (phone off, no signal) and is never joined.
 */

export interface RawTrackPoint extends LatLng {
  recordedAt: Date | string | number;
  accuracy?: number | null;
}

export interface CleanPoint extends LatLng {
  /** Epoch milliseconds. */
  t: number;
}

/** Fixes with a worse horizontal accuracy than this (metres) are dropped. */
export const MAX_ACCURACY_M = 100;
/** A time gap above this is a hole in the trail unless the phone stayed put. */
export const MAX_GAP_MS = 20 * 60 * 1000;
/** Two fixes this close together mean the phone stayed put across a gap. */
export const STATIONARY_RADIUS_M = 100;
/**
 * How long a silent stretch between two fixes at the same spot may count as "the phone was recording
 * and you stayed put" when judging coverage. The recorder (mobile/src/tasks/location.ts) uses a 25 m
 * distance filter, no time interval, and pauses itself when still, so a still phone really is silent
 * for hours, and a phone whose app was killed looks exactly the same. Neither can be told apart, so
 * only a short silence counts as covered: 45 minutes fits a coffee stop or a short visit, while a
 * longer gap proves nothing (a killed app that resumes at the hotel must not read as a covered day).
 * A longer gap counts as not covered at all, not up to this limit.
 */
export const COVERAGE_MAX_STATIONARY_GAP_MS = 45 * 60 * 1000;
/** Faster than this (m/s, about 1,080 km/h) between two fixes is a GPS glitch, not travel. */
export const MAX_PLAUSIBLE_SPEED_MPS = 300;
/** Default Douglas-Peucker tolerance, metres. */
export const DEFAULT_SIMPLIFY_EPSILON_M = 12;

/** A coordinate pair as `[latitude, longitude]`, the order Leaflet draws in. */
export type LatLngTuple = [number, number];

const isValidCoordinate = (p: LatLng): boolean =>
  Number.isFinite(p.latitude) &&
  Number.isFinite(p.longitude) &&
  Math.abs(p.latitude) <= 90 &&
  Math.abs(p.longitude) <= 180;

/**
 * Sort by time, drop duplicates, invalid coordinates and fixes with poor accuracy.
 * A fix with no reported accuracy is kept.
 */
export function cleanTrackPoints(
  points: readonly RawTrackPoint[],
  maxAccuracyM: number = MAX_ACCURACY_M
): { points: CleanPoint[]; droppedPoor: number } {
  const out: CleanPoint[] = [];
  let droppedPoor = 0;
  for (const p of points) {
    const t = p.recordedAt instanceof Date ? p.recordedAt.getTime() : new Date(p.recordedAt).getTime();
    if (!Number.isFinite(t) || !isValidCoordinate(p)) continue;
    if (p.accuracy != null && p.accuracy > maxAccuracyM) {
      droppedPoor++;
      continue;
    }
    out.push({ latitude: p.latitude, longitude: p.longitude, t });
  }
  out.sort((a, b) => a.t - b.t);
  const deduped: CleanPoint[] = [];
  for (const p of out) {
    if (deduped.length > 0 && deduped[deduped.length - 1].t === p.t) continue;
    deduped.push(p);
  }
  return { points: deduped, droppedPoor };
}

/**
 * True when the trail is continuous between two consecutive fixes (see the module note). A silent
 * gap over MAX_GAP_MS counts only when the fixes are at the same spot and the gap is at most
 * `maxStationaryGapMs` (unlimited by default, which is right for drawing a line: joining two fixes
 * at one spot is harmless).
 */
export function isContinuous(a: CleanPoint, b: CleanPoint, maxStationaryGapMs: number = Infinity): boolean {
  const gap = b.t - a.t;
  if (gap <= MAX_GAP_MS) return true;
  if (gap > maxStationaryGapMs) return false;
  return haversineMeters(a, b) <= STATIONARY_RADIUS_M;
}

/** True when getting from `a` to `b` in the time between them would need an impossible speed. */
export function isImpossibleJump(a: CleanPoint, b: CleanPoint): boolean {
  const seconds = (b.t - a.t) / 1000;
  const distance = haversineMeters(a, b);
  if (seconds <= 0) return distance > 0;
  return distance / seconds > MAX_PLAUSIBLE_SPEED_MPS;
}

/**
 * Split a sorted trail into continuous pieces: a new piece starts after a hole
 * in time (see {@link isContinuous}) or an impossible jump. Pieces with a
 * single fix are dropped, since they cannot be drawn as a line.
 */
export function splitIntoSegments(points: readonly CleanPoint[]): CleanPoint[][] {
  const segments: CleanPoint[][] = [];
  let current: CleanPoint[] = [];
  for (const p of points) {
    const prev = current[current.length - 1];
    if (prev && (!isContinuous(prev, p) || isImpossibleJump(prev, p))) {
      segments.push(current);
      current = [];
    }
    current.push(p);
  }
  if (current.length > 0) segments.push(current);
  return segments.filter((s) => s.length >= 2);
}

/** Planar metres from a local origin (equirectangular), good enough over a day's walk. */
function project(p: LatLng, origin: LatLng): [number, number] {
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * Math.cos((origin.latitude * Math.PI) / 180);
  return [(p.longitude - origin.longitude) * mPerDegLng, (p.latitude - origin.latitude) * mPerDegLat];
}

/** Distance in metres from `p` to the segment `a`-`b`, all in planar metres. */
function planarPointToSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Distance in metres from a point to the straight stretch between two fixes. */
export function distanceToStretchMeters(p: LatLng, a: LatLng, b: LatLng): number {
  return planarPointToSegment(project(p, a), [0, 0], project(b, a));
}

/**
 * Douglas-Peucker. Iterative (a day can hold tens of thousands of fixes, so
 * recursion could overflow the stack). Keeps the first and last point.
 */
export function simplifyDouglasPeucker<T extends LatLng>(points: readonly T[], epsilonM: number): T[] {
  if (points.length <= 2) return [...points];
  const origin = points[0];
  const xy = points.map((p) => project(p, origin));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop() as [number, number];
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = planarPointToSegment(xy[i], xy[first], xy[last]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > epsilonM) {
      keep[index] = true;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export interface RouteResult {
  /** Simplified pieces of the trail, each `[latitude, longitude][]` with at least two points. */
  segments: LatLngTuple[][];
  /** Distance walked, summed over the unsimplified, cleaned trail. */
  distanceMeters: number;
  /** Fixes that came in, and fixes left after cleaning and simplifying. */
  rawPointCount: number;
  pointCount: number;
  /** Fixes ignored for poor accuracy. */
  droppedPoor: number;
  startedAt: string | null;
  endedAt: string | null;
}

export interface BuildRouteOptions {
  epsilonM?: number;
  /** Ceiling on the points returned; the tolerance grows until the line fits. */
  maxPoints?: number;
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/** Sum of the leg lengths, ignoring jitter below 10 m so a parked phone does not add distance. */
function pathLengthMeters(segment: readonly CleanPoint[]): number {
  let total = 0;
  let anchor = segment[0];
  for (let i = 1; i < segment.length; i++) {
    const d = haversineMeters(anchor, segment[i]);
    if (d >= 10 || i === segment.length - 1) {
      total += d;
      anchor = segment[i];
    }
  }
  return total;
}

/** Clean, split, measure and simplify a trail in one go. */
export function buildRoute(points: readonly RawTrackPoint[], options: BuildRouteOptions = {}): RouteResult {
  const maxPoints = options.maxPoints ?? 1500;
  const { points: clean, droppedPoor } = cleanTrackPoints(points);
  const pieces = splitIntoSegments(clean);

  const distanceMeters = pieces.reduce((sum, s) => sum + pathLengthMeters(s), 0);

  let epsilon = options.epsilonM ?? DEFAULT_SIMPLIFY_EPSILON_M;
  let simplified = pieces.map((s) => simplifyDouglasPeucker(s, epsilon));
  let count = simplified.reduce((n, s) => n + s.length, 0);
  // Grow the tolerance until the line is small enough; bounded so it always ends.
  for (let attempt = 0; attempt < 12 && count > maxPoints; attempt++) {
    epsilon *= 2;
    simplified = pieces.map((s) => simplifyDouglasPeucker(s, epsilon));
    count = simplified.reduce((n, s) => n + s.length, 0);
  }

  return {
    segments: simplified.map((s) => s.map((p) => [round6(p.latitude), round6(p.longitude)] as LatLngTuple)),
    distanceMeters: Math.round(distanceMeters),
    rawPointCount: points.length,
    pointCount: count,
    droppedPoor,
    startedAt: clean.length > 0 ? new Date(clean[0].t).toISOString() : null,
    endedAt: clean.length > 0 ? new Date(clean[clean.length - 1].t).toISOString() : null,
  };
}

/**
 * Share of `[fromMs, toMs]` the trail covers: the time between consecutive
 * fixes counts when the trail is continuous there (see {@link isContinuous}).
 * Time before the first and after the last fix never counts.
 *
 * @returns A number from 0 to 1 (0 for an empty or invalid window)
 */
export function coverageFraction(points: readonly CleanPoint[], fromMs: number, toMs: number): number {
  const window = toMs - fromMs;
  if (!(window > 0) || points.length < 2) return 0;
  let covered = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!isContinuous(a, b, COVERAGE_MAX_STATIONARY_GAP_MS) || isImpossibleJump(a, b)) continue;
    const start = Math.max(a.t, fromMs);
    const end = Math.min(b.t, toMs);
    if (end > start) covered += end - start;
  }
  return Math.min(1, covered / window);
}

/**
 * The longest stretch of `[fromMs, toMs]` the trail does not cover (same rule as
 * {@link coverageFraction}), including time before the first and after the last fix.
 * An item with no time of its own could have been visited in any such stretch.
 */
export function longestUncoveredMs(points: readonly CleanPoint[], fromMs: number, toMs: number): number {
  if (!(toMs > fromMs)) return 0;
  const covered: Array<[number, number]> = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!isContinuous(a, b, COVERAGE_MAX_STATIONARY_GAP_MS) || isImpossibleJump(a, b)) continue;
    const start = Math.max(a.t, fromMs);
    const end = Math.min(b.t, toMs);
    if (end > start) covered.push([start, end]);
  }
  let longest = 0;
  let cursor = fromMs;
  for (const [start, end] of covered) {
    longest = Math.max(longest, start - cursor);
    cursor = Math.max(cursor, end);
  }
  return Math.max(longest, toMs - cursor);
}
