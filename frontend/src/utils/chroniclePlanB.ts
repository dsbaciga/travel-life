import type { ChronicleBlock } from './dayChronicle';
import type { WeatherDisplay } from '../types/weather';
import type { EntityLink } from '../types/entityLink';

/** Convention used on `EntityLink.notes` (`ACTIVITY -> ACTIVITY`, `relationship: 'RELATED'`) to mark an explicit Plan B backup. */
export const PLAN_B_LINK_NOTE = 'plan-b';

const INCLEMENT_REGEX = /\b(rain|rainy|shower|showers|storm|thunderstorm|drizzle|snow|sleet|hail|downpour|typhoon)\b/i;

const OUTDOOR_KEYWORDS = [
  'hike',
  'hiking',
  'trail',
  'park',
  'garden',
  'beach',
  'outdoor',
  'nature',
  'viewpoint',
  'overlook',
  'bike',
  'cycling',
  'kayak',
  'boat',
  'cruise',
  'zoo',
  'botanical',
  'walking tour',
  'bamboo',
  'mountain',
  'lake',
  'waterfall',
  'picnic',
  'snorkel',
  'surf',
];

const INDOOR_KEYWORDS = [
  'museum',
  'gallery',
  'aquarium',
  'shopping',
  'mall',
  'theater',
  'theatre',
  'cinema',
  'spa',
  'onsen',
  'indoor',
  'library',
  'planetarium',
  'arcade',
  'cooking class',
  'tea ceremony',
  'workshop',
  'market hall',
  'cathedral',
  'palace',
];

export interface WeatherSwapSuggestion {
  /** Scheduled activity on the rainy day to swap out. */
  outdoor: ChronicleBlock;
  /** Unscheduled activity from the Triage tray to swap in. */
  backup: ChronicleBlock;
  /** True when backed by an explicit Plan B entity link; false when inferred from categories/keywords. */
  explicit: boolean;
}

/** True when a day's forecast indicates rain, storm, snow, or meaningful precipitation (>= 2 mm). */
export function isInclementWeather(weather: WeatherDisplay | undefined | null): boolean {
  if (!weather) return false;
  if (weather.precipitation !== null && weather.precipitation >= 2) return true;
  if (weather.conditions && INCLEMENT_REGEX.test(weather.conditions)) return true;
  return false;
}

function activityHaystack(block: ChronicleBlock): string {
  return [block.title, block.raw?.category, block.raw?.description, block.notes]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function isLikelyOutdoor(block: ChronicleBlock): boolean {
  if (block.entityType !== 'activity') return false;
  const text = activityHaystack(block);
  if (INDOOR_KEYWORDS.some((kw) => text.includes(kw))) return false;
  return OUTDOOR_KEYWORDS.some((kw) => text.includes(kw));
}

export function isLikelyIndoor(block: ChronicleBlock): boolean {
  if (block.entityType !== 'activity') return false;
  const text = activityHaystack(block);
  return INDOOR_KEYWORDS.some((kw) => text.includes(kw));
}

export interface ActivityLinkRef {
  sourceType: EntityLink['sourceType'];
  sourceId: number;
  targetType?: EntityLink['targetType'];
  targetId: number;
  notes?: string | null;
}

export function isPlanBLink(link: ActivityLinkRef): boolean {
  if (link.sourceType !== 'ACTIVITY') return false;
  if (link.targetType && link.targetType !== 'ACTIVITY') return false;
  // When notes are loaded (full EntityLink), require the 'plan-b' marker;
  // slim links from getLinksByTargetType('ACTIVITY') omit notes.
  if (link.notes !== undefined) {
    return link.notes?.trim().toLowerCase() === PLAN_B_LINK_NOTE;
  }
  return true;
}

/**
 * Finds rainy-day swap suggestions for a day:
 * 1. Explicit Plan B links (`ACTIVITY -> ACTIVITY` with `notes === 'plan-b'`) take precedence.
 * 2. Otherwise, pairs scheduled outdoor activities with unscheduled indoor activities in the Triage tray.
 */
export function findWeatherSwapSuggestions({
  dayBlocks,
  unscheduledBlocks,
  entityLinks,
  weather,
}: {
  dayBlocks: readonly ChronicleBlock[];
  unscheduledBlocks: readonly ChronicleBlock[];
  entityLinks: readonly ActivityLinkRef[];
  weather: WeatherDisplay | undefined;
}): WeatherSwapSuggestion[] {
  if (!isInclementWeather(weather)) return [];

  const scheduledActivities = dayBlocks.filter((b) => b.entityType === 'activity');
  const unscheduledActivities = unscheduledBlocks.filter((b) => b.entityType === 'activity');
  if (scheduledActivities.length === 0 || unscheduledActivities.length === 0) return [];

  const unscheduledById = new Map(unscheduledActivities.map((b) => [b.entityId, b]));
  const suggestions: WeatherSwapSuggestion[] = [];
  const usedScheduled = new Set<number>();
  const usedBackups = new Set<number>();

  // 1. Explicit Plan B links first
  for (const link of entityLinks) {
    if (!isPlanBLink(link)) continue;
    const outdoor = scheduledActivities.find((b) => b.entityId === link.sourceId);
    const backup = unscheduledById.get(link.targetId);
    if (outdoor && backup && !usedScheduled.has(outdoor.entityId) && !usedBackups.has(backup.entityId)) {
      suggestions.push({ outdoor, backup, explicit: true });
      usedScheduled.add(outdoor.entityId);
      usedBackups.add(backup.entityId);
    }
  }

  // 2. Heuristic outdoor -> indoor fallback
  const outdoorCandidates = scheduledActivities.filter(
    (b) => !usedScheduled.has(b.entityId) && isLikelyOutdoor(b)
  );
  const indoorCandidates = unscheduledActivities.filter(
    (b) => !usedBackups.has(b.entityId) && isLikelyIndoor(b)
  );

  for (const outdoor of outdoorCandidates) {
    const backup = indoorCandidates.find((c) => !usedBackups.has(c.entityId));
    if (!backup) break;
    suggestions.push({ outdoor, backup, explicit: false });
    usedScheduled.add(outdoor.entityId);
    usedBackups.add(backup.entityId);
  }

  return suggestions;
}
