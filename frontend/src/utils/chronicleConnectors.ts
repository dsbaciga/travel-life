import type { ChronicleBlock } from './dayChronicle';
import { haversineKm } from './routePlanner';

/** Distances shorter than 50 m are treated as the same venue. */
const MIN_DISTANCE_KM = 0.05;
/** Below 2 km we estimate walking; at or above 2 km we estimate urban transit/driving. */
const WALK_THRESHOLD_KM = 2.0;
const WALK_KMH = 4.8;
const URBAN_TRAVEL_KMH = 28;
const DETOUR_FACTOR = 1.25;
/** Minimum free gap (minutes) before showing a "free" pill when there is no tight warning. */
export const MIN_FREE_GAP_MINUTES = 45;

export interface BlockConnector {
  /** Minutes between A's explicit end and B's start, or null if A has no explicit end or overlaps B. */
  gapMinutes: number | null;
  /** Straight-line km from A's exit point to B's start point, or null when either lacks coordinates. */
  distanceKm: number | null;
  /** Rough estimated travel minutes for `distanceKm`, or null when distance is unavailable. */
  estimatedMinutes: number | null;
  /** Suggested travel mode for display & maps deep-link. */
  mode: 'walking' | 'driving' | null;
  /** True when the gap is non-negative but shorter than estimated travel time + 5 min buffer. */
  isTight: boolean;
  /** Origin coordinates for a directions link (A's endPoint or point). */
  origin: { latitude: number; longitude: number; name?: string | null } | null;
  /** Destination coordinates for a directions link (B's point). */
  destination: { latitude: number; longitude: number; name?: string | null } | null;
}

function blockEndMs(block: ChronicleBlock): number | null {
  const end = block.entityType === 'transportation' ? block.raw?.arrivalTime : block.raw?.endTime;
  if (!end) return null;
  const ms = Date.parse(end);
  return Number.isNaN(ms) ? null : ms;
}

function blockStartMs(block: ChronicleBlock): number | null {
  if (!block.time || block.allDay) return null;
  const ms = Date.parse(block.time);
  return Number.isNaN(ms) ? null : ms;
}

/** "45m", "2h", "2h 15m". */
export function formatGapMinutes(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 60) return `${rounded}m`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Computes in-between connector metadata for every consecutive pair `(blocks[i], blocks[i + 1])`
 * of timed blocks on a day. Returns `null` for a pair when neither a meaningful gap nor a
 * non-trivial distance exists (so the UI renders nothing between them).
 */
export function buildBlockConnectors(
  timedBlocks: readonly ChronicleBlock[]
): Array<BlockConnector | null> {
  if (timedBlocks.length < 2) return [];

  const connectors: Array<BlockConnector | null> = [];
  for (let i = 0; i < timedBlocks.length - 1; i++) {
    const a = timedBlocks[i];
    const b = timedBlocks[i + 1];

    const aEnd = blockEndMs(a);
    const bStart = blockStartMs(b);
    let gapMinutes: number | null = null;
    if (aEnd !== null && bStart !== null) {
      const diff = Math.round((bStart - aEnd) / 60_000);
      // Negative gaps are overlaps; ChronicleOverlapChip already handles those.
      if (diff >= 0) gapMinutes = diff;
    }

    const fromPt = a.endPoint ?? a.point;
    const toPt = b.point;
    let distanceKm: number | null = null;
    let estimatedMinutes: number | null = null;
    let mode: 'walking' | 'driving' | null = null;
    let origin: BlockConnector['origin'] = null;
    let destination: BlockConnector['destination'] = null;

    if (fromPt && toPt) {
      const km = haversineKm(
        { latitude: fromPt.latitude, longitude: fromPt.longitude },
        { latitude: toPt.latitude, longitude: toPt.longitude }
      );
      if (km >= MIN_DISTANCE_KM) {
        distanceKm = km;
        if (km < WALK_THRESHOLD_KM) {
          mode = 'walking';
          estimatedMinutes = Math.max(1, Math.round(((km * DETOUR_FACTOR) / WALK_KMH) * 60));
        } else {
          mode = 'driving';
          estimatedMinutes = Math.max(2, Math.round(((km * DETOUR_FACTOR) / URBAN_TRAVEL_KMH) * 60));
        }
        origin = {
          latitude: fromPt.latitude,
          longitude: fromPt.longitude,
          name: a.endPlace?.name ?? a.place?.name ?? a.title,
        };
        destination = {
          latitude: toPt.latitude,
          longitude: toPt.longitude,
          name: b.place?.name ?? b.title,
        };
      }
    }

    const isTight =
      gapMinutes !== null &&
      estimatedMinutes !== null &&
      gapMinutes < estimatedMinutes + 5;

    const showFreeGap = gapMinutes !== null && gapMinutes >= MIN_FREE_GAP_MINUTES;
    if (!showFreeGap && distanceKm === null && !isTight) {
      connectors.push(null);
      continue;
    }

    connectors.push({
      gapMinutes,
      distanceKm,
      estimatedMinutes,
      mode,
      isTight,
      origin,
      destination,
    });
  }

  return connectors;
}
