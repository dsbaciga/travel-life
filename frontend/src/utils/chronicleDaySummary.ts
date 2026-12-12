import type { ChronicleBlock } from './dayChronicle';
import type { WeatherDisplay } from '../types/weather';
import type { IconName } from '../components/ui/Icon';
import { computeDayPacing, type DayPacingLevel } from './chroniclePacing';

export interface DayRailSummary {
  primaryCity: string | null;
  weatherIcon: IconName | null;
  pacingLevel: DayPacingLevel;
  itemCount: number;
  hasWarning: boolean;
}

/** Picks the most frequently referenced city on a day, preferring non-lodging stops then stays. */
function resolvePrimaryCity(blocks: readonly ChronicleBlock[]): string | null {
  const counts = new Map<string, number>();
  for (const b of blocks) {
    const city = b.place?.city?.trim() || b.endPlace?.city?.trim() || null;
    if (!city) continue;
    counts.set(city, (counts.get(city) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [city, count] of counts) {
    if (count > bestCount) {
      best = city;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Builds compact per-day telemetry for the Chronicle Day Rail sidebar:
 * primary city, weather icon, pacing tier, item count, and overlap/warning indicator.
 */
export function buildDayRailSummaries({
  days,
  blocksByDay,
  overlapsByDay,
  weatherByDay,
}: {
  days: readonly string[];
  blocksByDay: ReadonlyMap<string, ChronicleBlock[]>;
  overlapsByDay: ReadonlyMap<string, Map<string, string[]>>;
  weatherByDay: Record<string, WeatherDisplay>;
}): Map<string, DayRailSummary> {
  const result = new Map<string, DayRailSummary>();
  for (const day of days) {
    const blocks = blocksByDay.get(day) ?? [];
    const pacing = computeDayPacing(blocks);
    const overlaps = overlapsByDay.get(day);
    const weather = weatherByDay[day];

    result.set(day, {
      primaryCity: resolvePrimaryCity(blocks),
      weatherIcon: weather?.icon ?? null,
      pacingLevel: pacing.level,
      itemCount: pacing.stopCount,
      hasWarning: (overlaps?.size ?? 0) > 0,
    });
  }
  return result;
}
