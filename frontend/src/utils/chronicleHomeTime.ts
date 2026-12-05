import { formatTimeInTimezone, getTimezoneAbbreviation } from './timezone';

/** An instant on the viewer's home clock: "9:30 PM" and the zone's short name, "PST". */
export interface HomeTime {
  time: string;
  zone: string;
}

/**
 * A block's time on the home clock, for the "Show home time" toggle. Null when there is nothing to
 * add: no time, no home zone, the block is already in the home zone, or the two zones read the same
 * (two names for one offset, like Paris and Berlin).
 *
 * @param iso The block's instant.
 * @param blockZone The zone the block's own time is shown in.
 * @param homeTimezone The viewer's home zone, or null when the toggle is off.
 */
export function homeTimeFor(
  iso: string | null | undefined,
  blockZone: string | null | undefined,
  homeTimezone: string | null | undefined
): HomeTime | null {
  if (!iso || !homeTimezone || blockZone === homeTimezone) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  const time = formatTimeInTimezone(iso, homeTimezone, null, false);
  const zone = getTimezoneAbbreviation(homeTimezone, when);
  if (blockZone) {
    const sameClock =
      formatTimeInTimezone(iso, blockZone, null, false) === time &&
      getTimezoneAbbreviation(blockZone, when) === zone;
    if (sameClock) return null;
  }
  return { time, zone };
}

/**
 * Whether any time on the trip reads differently at home: the trip's zone, or any item's own zone,
 * is not the home zone. The "Show home time" toggle only appears when this is true.
 */
export function tripHasTimesAwayFromHome(
  homeTimezone: string,
  tripTimezone: string,
  itemZones: ReadonlyArray<string | null | undefined>
): boolean {
  if (tripTimezone !== homeTimezone) return true;
  return itemZones.some((zone) => Boolean(zone) && zone !== homeTimezone);
}
