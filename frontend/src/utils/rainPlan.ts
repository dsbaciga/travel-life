import type { Activity } from '../types/activity';
import type { WeatherDisplay } from '../types/weather';
import { dayKeyInTimezone } from './timezone';

/**
 * Activity categories that are outdoors. The category list is the user's own (defaults:
 * Sightseeing, Dining, Adventure, Entertainment, Shopping, Recreation, Cultural, Sports,
 * Wellness, Tour, Other), so this is a short allowlist of names that are clearly outside.
 * Sightseeing and Tour can equally be a museum or a walking tour, so they do not count, and
 * neither does a category this list has never heard of.
 */
const OUTDOOR_CATEGORIES = new Set(['adventure', 'recreation', 'sports', 'hiking', 'outdoors', 'outdoor']);

export function isOutdoorCategory(category: string | null | undefined): boolean {
  return !!category && OUTDOOR_CATEGORIES.has(category.trim().toLowerCase());
}

/** Daily rainfall (mm) at or above which a day counts as wet whatever its summary says. */
const WET_MM = 5;
/** Daily rainfall (mm) below which a day with no rain in its summary counts as dry. */
const DRY_MM = 1;
const RAIN_WORDS = /rain|drizzle|shower|storm|thunder/i;

/** Rain is likely: the forecast says so, or a lot of precipitation is expected. */
export function isRainLikely(weather: WeatherDisplay | null | undefined): boolean {
  if (!weather) return false;
  if (weather.conditions && RAIN_WORDS.test(weather.conditions)) return true;
  return weather.precipitation !== null && weather.precipitation >= WET_MM;
}

/** A forecast exists and shows no rain: nothing in its summary and almost no precipitation. */
export function isDryDay(weather: WeatherDisplay | null | undefined): boolean {
  if (!weather) return false;
  if (!weather.conditions && weather.high === null && weather.low === null) return false;
  if (weather.conditions && RAIN_WORDS.test(weather.conditions)) return false;
  return weather.precipitation === null || weather.precipitation < DRY_MM;
}

/** How many outdoor activities each Chronicle day (`YYYY-MM-DD`) has. */
export function outdoorActivityCounts(
  activities: readonly Activity[],
  resolveEntityTz: (entityTz: string | null | undefined) => string
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const activity of activities) {
    if (!isOutdoorCategory(activity.category) || !activity.startTime) continue;
    const day = dayKeyInTimezone(activity.startTime, resolveEntityTz(activity.timezone));
    if (day) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
}

export interface RainHint {
  /** The day rain is likely on, with outdoor plans. */
  rainDay: string;
  outdoorCount: number;
  /** The nearest later (or earlier) future day that looks dry, or null when none does. */
  dryDay: string | null;
}

interface RainHintInput {
  days: readonly string[];
  weatherByDay: Record<string, WeatherDisplay>;
  /** Today in the trip's zone. Only days after it are looked at. */
  todayKey: string | null;
  outdoorCounts: ReadonlyMap<string, number>;
  dismissed: ReadonlySet<string>;
}

/** The first future day with likely rain and outdoor plans that has not been dismissed, and a dry day to point at. */
export function findRainHint({ days, weatherByDay, todayKey, outdoorCounts, dismissed }: RainHintInput): RainHint | null {
  if (!todayKey) return null;
  const future = days.filter((d) => d > todayKey);
  const rainDay = future.find(
    (d) => !dismissed.has(d) && isRainLikely(weatherByDay[d]) && (outdoorCounts.get(d) ?? 0) > 0
  );
  if (!rainDay) return null;

  const at = days.indexOf(rainDay);
  const dryDay =
    future
      .filter((d) => d !== rainDay && isDryDay(weatherByDay[d]))
      .sort((a, b) => Math.abs(days.indexOf(a) - at) - Math.abs(days.indexOf(b) - at) || (a < b ? -1 : 1))[0] ?? null;

  return { rainDay, outdoorCount: outdoorCounts.get(rainDay) ?? 0, dryDay };
}
