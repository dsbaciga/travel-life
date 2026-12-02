import type { ChronicleBlock } from './dayChronicle';

/** The instants (ms) a timed block occupies. `end` is null for a block that is a single moment. */
interface Span {
  key: string;
  title: string;
  start: number;
  end: number | null;
}

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Only things you are physically doing can collide. Stays, journal entries and expenses span or
 * ignore the clock, so they never count.
 */
const TIMED_TYPES = new Set<ChronicleBlock['entityType']>(['activity', 'transportation', 'custom', 'food']);

function spanOf(block: ChronicleBlock): Span | null {
  if (block.allDay || !block.time || !TIMED_TYPES.has(block.entityType)) return null;
  const start = toMs(block.time);
  if (start == null) return null;
  const rawEnd = block.entityType === 'transportation' ? block.raw?.arrivalTime : block.raw?.endTime;
  const end = toMs(rawEnd);
  return { key: block.key, title: block.title, start, end: end != null && end > start ? end : null };
}

/**
 * Blocks on one day whose times overlap, as a map from block key to the titles it clashes with.
 *
 * A block with an end (an activity's end time, a transport's arrival) covers [start, end). A block
 * with no end is a single moment: it clashes only when it falls inside another block's range, so
 * two items that merely share a start do not warn. Back-to-back blocks (one ends as the next
 * starts) do not clash. Blocks with no time or marked all-day are ignored.
 */
export function findOverlappingBlocks(blocks: ChronicleBlock[]): Map<string, string[]> {
  const spans = blocks.map(spanOf).filter((s): s is Span => s !== null);
  spans.sort((a, b) => a.start - b.start);

  const clashes = new Map<string, string[]>();
  const add = (from: Span, other: Span) => {
    const list = clashes.get(from.key) ?? [];
    list.push(other.title);
    clashes.set(from.key, list);
  };

  for (let i = 0; i < spans.length; i += 1) {
    const a = spans[i];
    if (a.end == null) continue;
    // Spans are sorted by start, so every later span starting before a.end overlaps a.
    for (let j = i + 1; j < spans.length && spans[j].start < a.end; j += 1) {
      add(a, spans[j]);
      add(spans[j], a);
    }
  }
  return clashes;
}
