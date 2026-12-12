import { computeRouteProgress } from '../lib/vendored/routeProgress';
import type { ChronicleBlock } from './dayChronicle';

export type ChronicleNextUp =
  /** The selected day is not today: there is no "next". */
  | { state: 'not-today' }
  /** Today has no timed items. */
  | { state: 'nothing-timed' }
  /** Every timed item today has ended. */
  | { state: 'done' }
  | { state: 'next'; block: ChronicleBlock };

/** When a block ends, in ms: a transport's arrival or an item's end time, else null. */
function blockEndMs(block: ChronicleBlock): number | null {
  const end = block.entityType === 'transportation' ? block.raw?.arrivalTime : block.raw?.endTime;
  if (!end) return null;
  const ms = Date.parse(end);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * The first item of the day that has not ended yet, by the same rule as the route line
 * (`computeRouteProgress`): an item with an end time stays current until it passes, and all-day items
 * never take the marker. `blocks` are the day's blocks in order.
 */
export function findChronicleNextUp(
  blocks: readonly ChronicleBlock[],
  nowMs: number,
  isToday: boolean
): ChronicleNextUp {
  if (!isToday) return { state: 'not-today' };
  const timed = blocks.filter((b) => b.time && !b.allDay && !Number.isNaN(Date.parse(b.time)));
  if (timed.length === 0) return { state: 'nothing-timed' };
  const { stops } = computeRouteProgress(
    timed.map((b) => ({ start: Date.parse(b.time as string), end: blockEndMs(b), allDay: false })),
    nowMs,
    true
  );
  const index = stops.indexOf('next');
  return index >= 0 ? { state: 'next', block: timed[index] } : { state: 'done' };
}

export interface NowLinePosition {
  /** Index inside the timed blocks array before which the Now-Line should render (0..timed.length), or null when not applicable. */
  insertBeforeIndex: number | null;
  /** Block keys that have already ended before `nowMs`. */
  completedKeys: Set<string>;
}

/**
 * Computes where to place the live "Now" hairline within a day's timed blocks and which
 * blocks have already completed, using the same `computeRouteProgress` rule as `findChronicleNextUp`.
 */
export function findNowLinePosition(
  timedBlocks: readonly ChronicleBlock[],
  nowMs: number,
  isToday: boolean
): NowLinePosition {
  const completedKeys = new Set<string>();
  if (!isToday || timedBlocks.length === 0) {
    return { insertBeforeIndex: null, completedKeys };
  }

  const valid = timedBlocks
    .map((b, i) => ({
      block: b,
      index: i,
      start: b.time && !b.allDay ? Date.parse(b.time) : Number.NaN,
    }))
    .filter((entry) => !Number.isNaN(entry.start));

  if (valid.length === 0) {
    return { insertBeforeIndex: null, completedKeys };
  }

  const { stops } = computeRouteProgress(
    valid.map((entry) => ({
      start: entry.start,
      end: blockEndMs(entry.block),
      allDay: false,
    })),
    nowMs,
    true
  );

  let insertBeforeIndex: number | null = null;
  for (let i = 0; i < stops.length; i++) {
    if (stops[i] === 'past') {
      completedKeys.add(valid[i].block.key);
    } else if (insertBeforeIndex === null) {
      insertBeforeIndex = valid[i].index;
    }
  }

  if (insertBeforeIndex === null) {
    // Every timed block has completed: place the Now-Line after the last timed block.
    insertBeforeIndex = timedBlocks.length;
  }

  return { insertBeforeIndex, completedKeys };
}

