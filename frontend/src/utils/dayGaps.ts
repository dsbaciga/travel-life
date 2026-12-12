import type { ChronicleBlock } from './dayChronicle';
import type { AgendaPoint } from './agendaPoints';
import { haversineKm } from './routePlanner';

/**
 * The time between two consecutive timed items of a day, and what getting from one to the other
 * takes. `afterKey`..`endIso` is the contract shared with the gap suggestions; the remaining
 * fields are extras for the connector.
 */
export interface DayGap {
  /** The earlier item's block key. */
  afterKey: string;
  /** The later item's block key. */
  beforeKey: string;
  /** When the earlier item ends. With no known end this is its start (see `endKnown`). */
  startIso: string;
  /** When the later item starts. */
  endIso: string;
  /**
   * Whole minutes from `startIso` to `endIso`. When `endKnown` is false the earlier item may run
   * longer, so this is an upper bound on the time actually free.
   */
  freeMinutes: number;
  /** A place to look near for something to do in the gap, or null. */
  near: { latitude: number; longitude: number } | null;
  /** False when the earlier item has no end time (an activity with no end, a transport with no arrival). */
  endKnown: boolean;
  /** Where the earlier item ends (a transport ends at its destination), or null. */
  from: AgendaPoint | null;
  /** Where the later item starts, or null. */
  to: AgendaPoint | null;
  /** The zone the earlier item is in, or null. */
  timezone?: string | null;
}

/** Spare minutes below which a connection is tight. Mirrors TIGHT_BUFFER_MINUTES in the backend travelTime.service. */
export const TIGHT_BUFFER_MINUTES = 30;
/** Hops this far (straight-line) or less are walked; the backend decides the same way. */
export const WALK_MAX_KM = 1.5;
/** Two points closer than this are the same place. */
export const SAME_PLACE_KM = 0.05;
/** Open time at or beyond this is worth mentioning on its own, when there is no travel to show. */
export const FREE_TIME_MIN_MINUTES = 45;
/** With travel in the line, free time is named instead of spare time from this length. */
export const LONG_GAP_MINUTES = 120;
/** Gaps longer than this are not worth a routing request. */
export const MAX_ROUTED_GAP_MINUTES = 360;

/** The kinds of block that occupy time. Mirrors chronicleOverlaps. */
const TIMED_TYPES = new Set<ChronicleBlock['entityType']>(['activity', 'transportation', 'custom', 'food']);

interface TimedSpan {
  block: ChronicleBlock;
  start: number;
  /** Null when the block has no end time after its start. */
  end: number | null;
}

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

function spanOf(block: ChronicleBlock): TimedSpan | null {
  if (block.allDay || !block.time || !TIMED_TYPES.has(block.entityType)) return null;
  const start = toMs(block.time);
  if (start == null) return null;
  const rawEnd = block.entityType === 'transportation' ? block.raw?.arrivalTime : block.raw?.endTime;
  const end = toMs(rawEnd);
  return { block, start, end: end != null && end > start ? end : null };
}

/** Where a block ends: a transport at its destination, anything else at its own place. */
function endPlace(block: ChronicleBlock): AgendaPoint | null {
  return block.entityType === 'transportation' ? block.endPoint : block.point;
}

/**
 * The gaps between consecutive timed items of one day, earliest first.
 *
 * Only items that occupy time count (activities, transport, custom items, meals), as in
 * `findOverlappingBlocks`. A pair is skipped when there is no real gap: the later item starts
 * before the earlier one ends or before any item still running ends (the overlap chip already
 * warns about that), and two items with the same start. An earlier item with no end time is not
 * given a guessed one: the gap runs from its start and is flagged `endKnown: false`, so callers
 * never say "you won't make it" from a time nobody entered.
 */
export function computeDayGaps(blocks: ChronicleBlock[]): DayGap[] {
  const spans = blocks.map(spanOf).filter((s): s is TimedSpan => s !== null);
  // Array.sort is stable, so equal starts keep the day's own order.
  spans.sort((a, b) => a.start - b.start);

  const gaps: DayGap[] = [];
  // The item with the latest known end among those already passed: a short item nested in a
  // longer one must not start the gap, the longer one is still going.
  let owner: TimedSpan | null = null;
  for (let i = 0; i < spans.length - 1; i += 1) {
    const current = spans[i];
    const next = spans[i + 1];
    if (current.end != null && (owner === null || current.end >= (owner.end ?? -Infinity))) owner = current;
    // Whoever owns the latest known end, or this item when nothing earlier has one.
    const source = owner ?? current;
    // An unknown-end item that starts after the owner's end is the latest thing known; its gap
    // runs from its own start, as before.
    const useCurrent = current.end == null && (source.end == null || current.start >= source.end);
    const from0 = useCurrent ? current : source;
    const gapStart = from0.end ?? from0.start;
    const latestEnd = owner?.end ?? -Infinity;
    // Something earlier (or this item) is still going when the next one starts.
    // Back-to-back (known end equal to the next start) is kept: 0 minutes free across town is the
    // case this exists to catch. With no known end the item must start before the next one.
    if (latestEnd > next.start || (from0.end == null && gapStart >= next.start)) continue;

    const from = endPlace(from0.block);
    const to = next.block.point;
    gaps.push({
      afterKey: from0.block.key,
      beforeKey: next.block.key,
      startIso: new Date(gapStart).toISOString(),
      endIso: new Date(next.start).toISOString(),
      freeMinutes: Math.round((next.start - gapStart) / 60_000),
      near: from ?? to,
      endKnown: from0.end != null,
      from,
      to,
      timezone: from0.block.timezone ?? null,
    });
  }
  return gaps;
}

/** What the server said about one hop. */
export interface TravelEstimate {
  mode: 'walk' | 'drive';
  distanceKm: number;
  durationMinutes: number | null;
  /** 'estimate' is a straight-line guess. */
  source: 'route' | 'estimate';
}

/** The pair to ask the server about, or null when there is nothing to travel (no coordinates, or the same place). */
export function gapTravelPair(gap: DayGap): { from: AgendaPoint; to: AgendaPoint } | null {
  if (!gap.from || !gap.to) return null;
  if (haversineKm(gap.from, gap.to) < SAME_PLACE_KM) return null;
  if (gap.freeMinutes > MAX_ROUTED_GAP_MINUTES) return null;
  return { from: gap.from, to: gap.to };
}

/** Coordinates rounded to about 11 m, so a tiny edit to a place reuses the cached answer. */
export function roundedPointKey(p: AgendaPoint): string {
  return `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`;
}

export function gapTravelKey(pair: { from: AgendaPoint; to: AgendaPoint }): string {
  return `${roundedPointKey(pair.from)}>${roundedPointKey(pair.to)}`;
}

export type GapTone = 'quiet' | 'tight' | 'impossible';

export interface GapSummary {
  tone: GapTone;
  /** What the row shows. */
  text: string;
  /** Which icon to draw: the travel mode, or null for plain free time. */
  mode: 'walk' | 'drive' | null;
}

/** "45 min", "2 h", "1 h 30 min". */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * The connector's wording for a gap, or null when there is nothing worth saying.
 *
 * Travel is classified like the trip health check: no spare time is "impossible", under
 * TIGHT_BUFFER_MINUTES spare is "tight", anything else is fine. A straight-line estimate reads
 * "About ...". With no end time on the earlier item the free time is only an upper bound, so the
 * connector shows the travel time and only claims "not enough time" when even the start-to-start
 * time is too short.
 */
export function summarizeGap(gap: DayGap, travel: TravelEstimate | null | undefined): GapSummary | null {
  const duration = travel?.durationMinutes;
  const hasTravel = travel != null && duration != null && duration > 0;

  if (!hasTravel) {
    // Same place, no coordinates, no answer yet or offline: only an open stretch of 45 minutes or more is worth a line.
    if (gap.endKnown && gap.freeMinutes >= FREE_TIME_MIN_MINUTES) {
      return { tone: 'quiet', text: `${formatMinutes(gap.freeMinutes)} free`, mode: null };
    }
    return null;
  }

  const rounded = Math.max(1, Math.round(duration));
  const about = travel.source === 'estimate' ? 'about ' : '';
  const trip = `${about}${formatMinutes(rounded)} ${travel.mode === 'walk' ? 'walk' : 'drive'}`;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const spare = gap.freeMinutes - rounded;

  if (!gap.endKnown) {
    if (spare < 0) {
      return {
        tone: 'impossible',
        text: `Not enough time: ${trip}, ${formatMinutes(gap.freeMinutes)} between starts`,
        mode: travel.mode,
      };
    }
    return { tone: 'quiet', text: cap(trip), mode: travel.mode };
  }
  if (spare < 0) {
    return {
      tone: 'impossible',
      text: `Not enough time: ${trip}, ${formatMinutes(gap.freeMinutes)} free`,
      mode: travel.mode,
    };
  }
  if (spare < TIGHT_BUFFER_MINUTES) {
    return { tone: 'tight', text: `Tight: ${trip} · ${formatMinutes(spare)} spare`, mode: travel.mode };
  }
  const rest = spare >= LONG_GAP_MINUTES ? `${formatMinutes(gap.freeMinutes)} free` : `${formatMinutes(spare)} spare`;
  return { tone: 'quiet', text: `${cap(trip)} · ${rest}`, mode: travel.mode };
}
