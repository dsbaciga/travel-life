import type { ChronicleBlock } from './dayChronicle';
import { dayKeyInTimezone, formatDateOnly, formatTimeInTimezone, getTimezoneAbbreviation } from './timezone';

/** When a leg arrives, on the clock of the place it arrives at. */
export interface ChronicleArrival {
  /** "6:45 PM" */
  time: string;
  /** The arrival zone's short name ("JST"), or null when it is the trip's own zone. */
  zone: string | null;
  /** "Sat, Mar 13" when the leg runs past midnight, otherwise null. */
  day: string | null;
}

/**
 * A transport block's arrival, or null for anything else and for a leg with no arrival time.
 *
 * The day is named when the leg crosses midnight in the trip's zone. It is also named when the
 * arrival's own local date differs from the departure's, since the row sits on the departure day and
 * a bare time would read as that day. The date shown is always the local one, to match the time.
 */
export function chronicleArrival(block: ChronicleBlock, tripTimezone?: string | null): ChronicleArrival | null {
  const iso = block.entityType === 'transportation' ? block.raw?.arrivalTime : null;
  if (!iso) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;

  // An arrival with no zone of its own follows the departure's.
  const arrivalZone = block.raw?.endTimezone || block.timezone;
  const tripZone = tripTimezone || block.timezone;
  const localDay = dayKeyInTimezone(iso, arrivalZone);
  const crossesMidnight =
    Boolean(block.time) &&
    (dayKeyInTimezone(block.time, tripZone) !== dayKeyInTimezone(iso, tripZone) ||
      dayKeyInTimezone(block.time, block.timezone) !== localDay);

  return {
    time: formatTimeInTimezone(iso, arrivalZone, null, false),
    zone: arrivalZone !== tripZone ? getTimezoneAbbreviation(arrivalZone, when) : null,
    day:
      crossesMidnight && localDay
        ? // Kept on one line, so a narrow card never ends a line on "Mar" and starts the next on "13".
          (formatDateOnly(localDay, { weekday: 'short', month: 'short', day: 'numeric' })?.replace(/ /g, '\u00a0') ?? null)
        : null,
  };
}

/** "6:45 PM JST, Sat, Mar 13" */
export function chronicleArrivalLabel({ time, zone, day }: ChronicleArrival): string {
  return [[time, zone].filter(Boolean).join(' '), day].filter(Boolean).join(', ');
}
