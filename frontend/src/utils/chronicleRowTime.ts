import type { ChronicleBlock } from './dayChronicle';
import { formatTimeInTimezone, getTimezoneAbbreviation } from './timezone';
import { homeTimeFor, type HomeTime } from './chronicleHomeTime';

/** Time of day on one line, plus the zone when it is not the trip's, plus the home time when asked for. */
export function rowTime(
  block: ChronicleBlock,
  tripTimezone?: string,
  homeTimezone?: string | null
): { time: string; zone: string | null; home: HomeTime | null } | null {
  if (!block.time) return null;
  const time = formatTimeInTimezone(block.time, block.timezone, null, false);
  const zone =
    tripTimezone && block.timezone && block.timezone !== tripTimezone
      ? getTimezoneAbbreviation(block.timezone, new Date(block.time))
      : null;
  return { time, zone, home: homeTimeFor(block.time, block.timezone, homeTimezone) };
}
