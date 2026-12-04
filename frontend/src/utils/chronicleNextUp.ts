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
