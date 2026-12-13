import { isLikelyOutdoor } from './chroniclePlanB';
import type { ChronicleBlock } from './dayChronicle';
import type { WeatherDisplay } from '../types/weather';
import { dayKeyInTimezone, formatTimeInTimezone, resolveTimezone } from './timezone';

export type DaylightKind = 'sunrise' | 'golden-hour' | 'sunset';

export interface DaylightMarker {
  kind: DaylightKind;
  label: string;
  iso: string;
  ms: number;
  /** The zone the marker's time is shown in: the zone of the place the day is spent in. */
  timezone: string;
  /** True when that zone differs from the trip's, so the time needs its zone label. */
  showZone: boolean;
  /** Index within `timedBlocks` before which this marker is placed (0..timedBlocks.length). */
  insertBeforeIndex: number;
}

export interface AfterSunsetWarning {
  label: string;
  note: string;
  sunsetTime: string;
}

const MINUTE_MS = 60_000;
const GOLDEN_HOUR_OFFSET_MS = 45 * MINUTE_MS;
const MIN_DAYLIGHT_SPAN_MS = 90 * MINUTE_MS;
const SUNSET_START_GRACE_MS = 10 * MINUTE_MS;
const AFTER_SUNSET_END_BUFFER_MS = 30 * MINUTE_MS;
/** An activity that ends before this hour on the morning after it started still counts as the same night. */
const SAME_NIGHT_END_HOUR = 5;

function parseInstantMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function hourInTimezone(iso: string, timezone: string): number | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      hour12: false,
    }).formatToParts(date);
    const hourStr = parts.find((part) => part.type === 'hour')?.value;
    if (!hourStr) return null;
    const hour = Number(hourStr);
    if (!Number.isFinite(hour)) return null;
    return hour === 24 ? 0 : hour;
  } catch {
    return null;
  }
}

/**
 * The zone a Chronicle day is spent in: the zone most of its timed blocks are in. A day that
 * crosses zones (a flight from Tokyo to New York) takes the zone with the most stops, and a tie
 * goes to the zone of the earlier stop. Falls back to the trip's zone when no block has one.
 */
export function resolveDayZone(
  timedBlocks: readonly ChronicleBlock[],
  tripTimezone: string
): string {
  const counts = new Map<string, number>();
  for (const block of timedBlocks) {
    if (!block.time || !block.timezone) continue;
    counts.set(block.timezone, (counts.get(block.timezone) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [zone, count] of counts) {
    if (count > bestCount) {
      best = zone;
      bestCount = count;
    }
  }
  return resolveTimezone(best, tripTimezone);
}

/** The instant when it falls on the Chronicle day (in the day's zone), else null. A stored sunrise or sunset can belong to another date. */
function instantOnDay(
  iso: string | null | undefined,
  dayKey: string,
  dayZone: string
): number | null {
  const ms = parseInstantMs(iso);
  if (ms === null) return null;
  return dayKeyInTimezone(iso, dayZone) === dayKey ? ms : null;
}

function nextDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function findInsertBeforeIndex(ms: number, blockTimes: Array<number | null>): number {
  for (let i = 0; i < blockTimes.length; i++) {
    const blockMs = blockTimes[i];
    if (blockMs !== null && blockMs >= ms) {
      return i;
    }
  }
  return blockTimes.length;
}

/**
 * Builds chronological Sunrise, Golden Hour (~45 min before sunset), and Sunset markers
 * aligned to the day's timed Chronicle blocks.
 *
 * A sunrise or sunset that does not fall on `dayKey` (in the zone the day is spent in) is ignored,
 * because a stored forecast can belong to another date. Marker times use that same day zone and
 * carry `showZone` when it differs from the trip's.
 *
 * Sunset and Golden Hour appear whenever there is at least one timed block on the day.
 * Sunrise appears only when at least one timed block starts before 10:00 AM in its own zone,
 * or before sunrise, avoiding visual clutter on afternoons-only days.
 */
export function buildDaylightMarkers(
  weather: WeatherDisplay | undefined | null,
  timedBlocks: readonly ChronicleBlock[],
  tripTimezone: string,
  dayKey: string
): DaylightMarker[] {
  if (!weather || timedBlocks.length === 0) return [];

  const dayZone = resolveDayZone(timedBlocks, tripTimezone);
  const showZone = dayZone !== resolveTimezone(tripTimezone);
  const sunriseMs = instantOnDay(weather.sunrise, dayKey, dayZone);
  const sunsetMs = instantOnDay(weather.sunset, dayKey, dayZone);
  if (sunriseMs === null && sunsetMs === null) return [];

  const blockTimes = timedBlocks.map((block) => parseInstantMs(block.time));
  const markers: DaylightMarker[] = [];

  if (sunriseMs !== null && weather.sunrise) {
    const hasEarlyBlock = timedBlocks.some((block, idx) => {
      const blockMs = blockTimes[idx];
      if (blockMs === null) return false;
      if (blockMs < sunriseMs) return true;
      if (!block.time) return false;
      const hour = hourInTimezone(block.time, resolveTimezone(block.timezone, tripTimezone));
      return hour !== null && hour < 10;
    });

    if (hasEarlyBlock) {
      markers.push({
        kind: 'sunrise',
        label: 'Sunrise',
        iso: weather.sunrise,
        ms: sunriseMs,
        timezone: dayZone,
        showZone,
        insertBeforeIndex: findInsertBeforeIndex(sunriseMs, blockTimes),
      });
    }
  }

  if (sunsetMs !== null && weather.sunset) {
    const hasRoomForGoldenHour =
      sunriseMs === null || sunsetMs > sunriseMs + MIN_DAYLIGHT_SPAN_MS;

    if (hasRoomForGoldenHour) {
      const goldenHourMs = sunsetMs - GOLDEN_HOUR_OFFSET_MS;
      markers.push({
        kind: 'golden-hour',
        label: 'Golden hour',
        iso: new Date(goldenHourMs).toISOString(),
        ms: goldenHourMs,
        timezone: dayZone,
        showZone,
        insertBeforeIndex: findInsertBeforeIndex(goldenHourMs, blockTimes),
      });
    }

    markers.push({
      kind: 'sunset',
      label: 'Sunset',
      iso: weather.sunset,
      ms: sunsetMs,
      timezone: dayZone,
      showZone,
      insertBeforeIndex: findInsertBeforeIndex(sunsetMs, blockTimes),
    });
  }

  return markers;
}

/**
 * Flags likely outdoor activities whose timed start is near/after sunset, or whose end falls more
 * than 30 minutes past sunset on the same evening. The end test only applies when the end is on the
 * block's own local day, or in the small hours of the night that follows; an activity that runs
 * overnight into the morning, or over several days, is judged by its start alone.
 *
 * `dayKey` is the Chronicle day the block is filed under; a sunset on another date is ignored.
 * `dayZone` is the zone the day is spent in (see `resolveDayZone`); the sunset time is shown in it.
 * Without it the block's own zone is used. A time is labelled with its zone when that differs from
 * the trip's zone, or from the other time in the note.
 */
export function checkAfterSunset(
  block: ChronicleBlock,
  weather: WeatherDisplay | undefined | null,
  tripTimezone: string,
  dayKey: string,
  dayZone?: string
): AfterSunsetWarning | null {
  if (block.allDay || !block.time || !weather?.sunset) return null;
  if (!isLikelyOutdoor(block)) return null;

  const blockZone = resolveTimezone(block.timezone, tripTimezone);
  const sunsetZone = resolveTimezone(dayZone, blockZone);
  const startMs = parseInstantMs(block.time);
  const sunsetMs = instantOnDay(weather.sunset, dayKey, sunsetZone);
  if (startMs === null || sunsetMs === null) return null;

  const endMs = parseInstantMs(block.raw?.endTime);
  const startsNearOrAfterSunset = startMs >= sunsetMs - SUNSET_START_GRACE_MS;
  const endsWellAfterSunset =
    endMs !== null &&
    endMs > sunsetMs + AFTER_SUNSET_END_BUFFER_MS &&
    endsTheSameEvening(block.time, block.raw!.endTime!, blockZone);

  if (!startsNearOrAfterSunset && !endsWellAfterSunset) return null;

  const tripZone = resolveTimezone(tripTimezone);
  const zonesDiffer = blockZone !== sunsetZone;
  const sunsetTime = formatTimeInTimezone(
    weather.sunset,
    sunsetZone,
    undefined,
    zonesDiffer || sunsetZone !== tripZone
  );
  const startTime = formatTimeInTimezone(
    block.time,
    blockZone,
    undefined,
    zonesDiffer || blockZone !== tripZone
  );

  let note: string;
  if (startMs >= sunsetMs) {
    note = `Sunset is at ${sunsetTime}. This outdoor stop starts at ${startTime}.`;
  } else if (startsNearOrAfterSunset) {
    note = `Sunset is at ${sunsetTime}. This outdoor stop starts at ${startTime}, just before dark.`;
  } else {
    const endTime = formatTimeInTimezone(
      block.raw!.endTime!,
      blockZone,
      undefined,
      zonesDiffer || blockZone !== tripZone
    );
    note = `Sunset is at ${sunsetTime}. This outdoor stop runs until ${endTime}, past dark.`;
  }

  return {
    label: 'After sunset',
    note,
    sunsetTime,
  };
}

/** True when `endIso` is on the same local day as `startIso`, or in the small hours of the next one. */
function endsTheSameEvening(startIso: string, endIso: string, zone: string): boolean {
  const startDay = dayKeyInTimezone(startIso, zone);
  const endDay = dayKeyInTimezone(endIso, zone);
  if (!startDay || !endDay) return false;
  if (endDay === startDay) return true;
  if (endDay !== nextDayKey(startDay)) return false;
  const endHour = hourInTimezone(endIso, zone);
  return endHour !== null && endHour < SAME_NIGHT_END_HOUR;
}
