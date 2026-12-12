import { haversineMeters, type LatLng } from './vendored/geo';
import {
  cleanTrackPoints,
  coverageFraction,
  distanceToStretchMeters,
  longestUncoveredMs,
  isContinuous,
  isImpossibleJump,
  type CleanPoint,
  type RawTrackPoint,
} from './trackRoute';

/**
 * Compare a day's recorded trail with the plan.
 *
 * - "Skipped?": a planned item with coordinates the trail never came near, but
 *   only on a day (and, for a timed item, a time window) the trail covers well.
 * - "Stopped here": a place the user stayed at for 30+ minutes within about
 *   100 m that matches no item, stay or place of the trip.
 *
 * Absence of points is not evidence of absence. With poor or partial coverage
 * this module returns nothing rather than a guess.
 */

/** A planned item must be at least this close to the trail to count as visited. */
export const VISIT_RADIUS_M = 300;
/** A stop closer than this to a known place is explained by it. */
export const KNOWN_PLACE_RADIUS_M = 150;
/** Stay-point detection: the fixes of one stop stay within this distance of its first fix. */
export const STOP_RADIUS_M = 100;
export const MIN_STOP_MINUTES = 30;
/** A single "stop" longer than this is the phone being left somewhere or off, not a visit. */
export const MAX_STOP_MINUTES = 6 * 60;
/**
 * A stop is bounded by its first and last fix (a still phone records nothing in between), so those two
 * fixes may be this far apart in time. Beyond it the phone was more likely off than still: a day
 * resumed at the hotel must not read as a 12-hour stop. Three hours covers a long lunch or a show.
 */
export const STOP_MAX_SILENT_GAP_MS = 3 * 60 * 60 * 1000;
/** Share of the awake daytime the trail must cover before "Skipped?" is said at all. */
export const MIN_DAY_COVERAGE = 0.7;
/** Share of a timed item's own window (padded) the trail must cover. */
export const MIN_ITEM_COVERAGE = 0.8;
/**
 * An item with no time of its own could have been visited in any hole of the trail, so it is judged
 * only when no hole in the coverage window is longer than this.
 */
export const MAX_HOLE_FOR_UNTIMED_MS = 45 * 60 * 1000;
/** Padding around a timed item's own start and end when judging coverage. */
export const ITEM_WINDOW_PAD_MS = 30 * 60 * 1000;
/** A timed item without an end is judged over this long. */
export const DEFAULT_ITEM_MS = 60 * 60 * 1000;

export interface PlannedItemInput extends LatLng {
  id: number;
  name: string;
  /** Epoch ms; null for an all-day or untimed item. */
  startMs: number | null;
  endMs: number | null;
}

export interface DayWindow {
  /** Start and end of the calendar day. */
  dayStartMs: number;
  dayEndMs: number;
  /** The part of the day allowed to hold stops; night hours are outside it. */
  awakeStartMs: number;
  awakeEndMs: number;
  /** The daytime the trail must cover well before "Skipped?" is said at all. */
  coverageStartMs: number;
  coverageEndMs: number;
}

export interface DetectVisitsInput {
  points: readonly RawTrackPoint[];
  window: DayWindow;
  items: readonly PlannedItemInput[];
  /** Every place of the trip with coordinates (items, stays, saved places): a stop here is "logged". */
  knownPlaces: readonly LatLng[];
  /** Lodging and the airports/stations of the day's transport: never reported either way. */
  ignorePlaces: readonly LatLng[];
}

export interface SkippedItem {
  id: number;
  name: string;
}

export interface UnloggedStop extends LatLng {
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
}

export interface VisitDetection {
  /** `good` when the trail covers enough of the day to judge skipped items. */
  coverage: { fraction: number; good: boolean };
  skipped: SkippedItem[];
  stops: UnloggedStop[];
}

/** Whether the trail passes within `radiusM` of `place` during the day, counting the stretches between fixes. */
export function trailCameNear(points: readonly CleanPoint[], place: LatLng, radiusM: number): boolean {
  if (points.length === 0) return false;
  for (let i = 0; i < points.length; i++) {
    if (haversineMeters(points[i], place) <= radiusM) return true;
    if (i > 0) {
      const a = points[i - 1];
      const b = points[i];
      // Only trust a straight line between two fixes the trail really joins.
      if (isContinuous(a, b) && !isImpossibleJump(a, b) && distanceToStretchMeters(place, a, b) <= radiusM) {
        return true;
      }
    }
  }
  return false;
}

interface RawStop extends LatLng {
  startMs: number;
  endMs: number;
}

/**
 * Anchor-and-sweep stay points. The fixes of one stop must all lie within the
 * radius of the first fix and never cross a hole in the trail. A quiet phone
 * records nothing (25 m distance filter), so the first and last fix of a stop
 * are what bound it.
 */
function findStops(points: readonly CleanPoint[], radiusM: number): RawStop[] {
  const stops: RawStop[] = [];
  let i = 0;
  while (i < points.length) {
    let j = i + 1;
    while (
      j < points.length &&
      haversineMeters(points[i], points[j]) <= radiusM &&
      isContinuous(points[j - 1], points[j], STOP_MAX_SILENT_GAP_MS)
    ) {
      j++;
    }
    const slice = points.slice(i, j);
    if (slice.length >= 2) {
      stops.push({
        latitude: slice.reduce((s, p) => s + p.latitude, 0) / slice.length,
        longitude: slice.reduce((s, p) => s + p.longitude, 0) / slice.length,
        startMs: slice[0].t,
        endMs: slice[slice.length - 1].t,
      });
      i = j;
    } else {
      i++;
    }
  }
  return stops;
}

const near = (p: LatLng, places: readonly LatLng[], radiusM: number): boolean =>
  places.some((place) => haversineMeters(p, place) <= radiusM);

/** Detect skipped items and unlogged stops for one day. Pure: no I/O. */
export function detectVisits(input: DetectVisitsInput): VisitDetection {
  const { window, items, knownPlaces, ignorePlaces } = input;
  const { points } = cleanTrackPoints(input.points);
  const day = points.filter((p) => p.t >= window.dayStartMs && p.t < window.dayEndMs);

  const fraction = coverageFraction(day, window.coverageStartMs, window.coverageEndMs);
  const good = fraction >= MIN_DAY_COVERAGE;
  const noBigHole =
    longestUncoveredMs(day, window.coverageStartMs, window.coverageEndMs) <= MAX_HOLE_FOR_UNTIMED_MS;

  const skipped: SkippedItem[] = [];
  if (good) {
    for (const item of items) {
      if (near(item, ignorePlaces, KNOWN_PLACE_RADIUS_M)) continue;
      if (item.startMs == null && !noBigHole) continue;
      if (item.startMs != null) {
        const end = item.endMs ?? item.startMs + DEFAULT_ITEM_MS;
        const itemCoverage = coverageFraction(
          day,
          item.startMs - ITEM_WINDOW_PAD_MS,
          Math.max(end, item.startMs + 1) + ITEM_WINDOW_PAD_MS
        );
        if (itemCoverage < MIN_ITEM_COVERAGE) continue;
      }
      if (!trailCameNear(day, item, VISIT_RADIUS_M)) skipped.push({ id: item.id, name: item.name });
    }
  }

  const stops: UnloggedStop[] = [];
  for (const stop of findStops(day, STOP_RADIUS_M)) {
    // Night hours never count: clip the stop to the awake window.
    const startMs = Math.max(stop.startMs, window.awakeStartMs);
    const endMs = Math.min(stop.endMs, window.awakeEndMs);
    const minutes = (endMs - startMs) / 60000;
    if (minutes < MIN_STOP_MINUTES || minutes > MAX_STOP_MINUTES) continue;
    if (near(stop, ignorePlaces, KNOWN_PLACE_RADIUS_M)) continue;
    if (near(stop, knownPlaces, KNOWN_PLACE_RADIUS_M)) continue;
    stops.push({
      latitude: Math.round(stop.latitude * 1e6) / 1e6,
      longitude: Math.round(stop.longitude * 1e6) / 1e6,
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      durationMinutes: Math.round(minutes),
    });
  }

  return { coverage: { fraction: Math.round(fraction * 100) / 100, good }, skipped, stops };
}
