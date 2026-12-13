import { isLikelyOutdoor } from './chroniclePlanB';
import type { ChronicleBlock } from './dayChronicle';
import type { WeatherDisplay } from '../types/weather';
import { formatTimeInTimezone } from './timezone';

export type DaylightKind = 'sunrise' | 'golden-hour' | 'sunset';

export interface DaylightMarker {
  kind: DaylightKind;
  label: string;
  iso: string;
  ms: number;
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
 * Sunset and Golden Hour appear whenever there is at least one timed block on the day.
 * Sunrise appears only when at least one timed block starts before 10:00 AM or before sunrise,
 * avoiding visual clutter on afternoons-only days.
 */
export function buildDaylightMarkers(
  weather: WeatherDisplay | undefined | null,
  timedBlocks: readonly ChronicleBlock[],
  tripTimezone?: string
): DaylightMarker[] {
  if (!weather || timedBlocks.length === 0) return [];

  const sunriseMs = parseInstantMs(weather.sunrise);
  const sunsetMs = parseInstantMs(weather.sunset);
  if (sunriseMs === null && sunsetMs === null) return [];

  const blockTimes = timedBlocks.map((block) => parseInstantMs(block.time));
  const markers: DaylightMarker[] = [];

  if (sunriseMs !== null && weather.sunrise) {
    const hasEarlyBlock = timedBlocks.some((block, idx) => {
      const blockMs = blockTimes[idx];
      if (blockMs === null) return false;
      if (blockMs < sunriseMs) return true;
      if (!block.time) return false;
      const tz = tripTimezone || block.timezone || 'UTC';
      const hour = hourInTimezone(block.time, tz);
      return hour !== null && hour < 10;
    });

    if (hasEarlyBlock) {
      markers.push({
        kind: 'sunrise',
        label: 'Sunrise',
        iso: weather.sunrise,
        ms: sunriseMs,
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
        insertBeforeIndex: findInsertBeforeIndex(goldenHourMs, blockTimes),
      });
    }

    markers.push({
      kind: 'sunset',
      label: 'Sunset',
      iso: weather.sunset,
      ms: sunsetMs,
      insertBeforeIndex: findInsertBeforeIndex(sunsetMs, blockTimes),
    });
  }

  return markers;
}

/**
 * Flags likely outdoor activities whose timed start is near/after sunset or whose end time
 * extends more than 30 minutes past sunset.
 */
export function checkAfterSunset(
  block: ChronicleBlock,
  weather: WeatherDisplay | undefined | null,
  tripTimezone: string
): AfterSunsetWarning | null {
  if (block.allDay || !block.time || !weather?.sunset) return null;
  if (!isLikelyOutdoor(block)) return null;

  const startMs = parseInstantMs(block.time);
  const sunsetMs = parseInstantMs(weather.sunset);
  if (startMs === null || sunsetMs === null) return null;

  const endMs = parseInstantMs(block.raw?.endTime);
  const startsNearOrAfterSunset = startMs >= sunsetMs - SUNSET_START_GRACE_MS;
  const endsWellAfterSunset = endMs !== null && endMs > sunsetMs + AFTER_SUNSET_END_BUFFER_MS;

  if (!startsNearOrAfterSunset && !endsWellAfterSunset) return null;

  const displayZone = tripTimezone || block.timezone || 'UTC';
  const blockZone = block.timezone || displayZone;
  const zonesDiffer = blockZone !== displayZone;
  const sunsetTime = formatTimeInTimezone(weather.sunset, displayZone, undefined, zonesDiffer);
  const startTime = formatTimeInTimezone(block.time, blockZone, undefined, zonesDiffer);

  let note: string;
  if (startMs >= sunsetMs) {
    note = `Sunset is at ${sunsetTime} — this outdoor stop starts at ${startTime}.`;
  } else if (startsNearOrAfterSunset) {
    note = `Sunset is at ${sunsetTime} — this outdoor stop starts at ${startTime}, just before dark.`;
  } else {
    const endTime = formatTimeInTimezone(block.raw!.endTime!, blockZone, undefined, zonesDiffer);
    note = `Sunset is at ${sunsetTime} — this outdoor stop runs until ${endTime}, past dark.`;
  }

  return {
    label: 'After sunset',
    note,
    sunsetTime,
  };
}
