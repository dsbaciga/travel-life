/**
 * The trip story: one calm page that retells a trip day by day.
 *
 * `buildTripStory` is pure. Both the signed-in page and the public share page map what they hold
 * into `BuildStoryInput` and render the result with the same components, so the public page can
 * only ever show what its own payload carried into the builder.
 */
import { dayKeyInTimezone, extractDatePortion, formatDateOnly } from './timezone';

/** Most photos shown for one day. */
export const MAX_DAY_PHOTOS = 6;
/** How many of a day's photos stand in when nothing is starred. */
export const FALLBACK_DAY_PHOTOS = 3;
/** Most meals shown for one day. */
export const MAX_DAY_MEALS = 3;
/** A meal needs at least this rating to count as one of the best, unless you would order it again. */
export const BEST_MEAL_RATING = 4;

const MAX_TRIP_DAYS = 400;
const DAY_MS = 86_400_000;

export interface StoryPhoto {
  id: number;
  caption: string | null;
  takenAt: string | null;
  starred: boolean;
  source: 'local' | 'immich';
  /** Path or API path of the thumbnail. */
  thumbnailPath: string | null;
  /** Path or API path of the full-size image. */
  fullPath: string | null;
}

export interface StoryActivityInput {
  id: number;
  name: string;
  startIso: string | null;
  timezone: string | null;
  /** The place the activity happens at, when it has one. */
  place: { key: string; name: string; latitude: number | null; longitude: number | null } | null;
}

export interface StoryMealInput {
  id: number;
  restaurantName: string;
  dish: string;
  /** Calendar day (YYYY-MM-DD); null means use the linked activity's day. */
  date: string | null;
  activityId: number | null;
  rating: number | null;
  orderAgain: boolean;
}

export interface StoryJournalInput {
  id: number;
  title: string | null;
  content: string;
  /** YYYY-MM-DD (or an ISO timestamp at midnight); null for a trip-level entry. */
  date: string | null;
  entryType?: string;
}

export interface BuildStoryInput {
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  tripTimezone: string | null;
  /** Picks the zone to measure a day in (entity, then trip, then user, then browser). */
  resolveTz: (...candidates: Array<string | null | undefined>) => string;
  journal: StoryJournalInput[];
  photos: StoryPhoto[];
  activities: StoryActivityInput[];
  meals: StoryMealInput[];
}

export interface StoryPlace {
  key: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
}

export interface StoryMeal {
  id: number;
  restaurantName: string;
  dish: string;
  rating: number | null;
  orderAgain: boolean;
}

export interface StoryJournalText {
  id: number;
  title: string | null;
  content: string;
}

export interface StoryDay {
  /** YYYY-MM-DD */
  key: string;
  /** 1-based day of the trip, or null for a day outside its dates. */
  number: number | null;
  dateLabel: string;
  journal: StoryJournalText[];
  /** The photos shown: the starred ones, else a few of the day's. */
  photos: StoryPhoto[];
  /** All of the day's photos, shown or not. */
  photoCount: number;
  places: StoryPlace[];
  meals: StoryMeal[];
  /** The day has something to read or look at, so it gets its own section. */
  hasStory: boolean;
}

export interface TripStoryModel {
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  dateRangeLabel: string | null;
  dayCountLabel: string | null;
  intro: StoryJournalText | null;
  /** Other undated entries, shown read-only near the end. */
  notes: StoryJournalText[];
  days: StoryDay[];
  /** Days with a story of their own, in order. */
  storyDays: StoryDay[];
  /** Days with nothing to tell, folded away. */
  quietDays: StoryDay[];
  hasStarredPhotos: boolean;
  photoTotal: number;
}

/** Stops that can be drawn on a map: a place with both coordinates. */
export function mappablePlaces(
  places: StoryPlace[]
): Array<StoryPlace & { latitude: number; longitude: number }> {
  return places.filter(
    (p): p is StoryPlace & { latitude: number; longitude: number } =>
      typeof p.latitude === 'number' && typeof p.longitude === 'number'
  );
}

const hasText = (text: string | null | undefined): boolean => !!text && text.trim().length > 0;

/**
 * The trip's introduction: an undated entry typed `trip`, and only that. Ordinary undated entries
 * (notes the composer makes) are never the introduction, so editing it can not overwrite one.
 * With several, the oldest wins, so the pick does not change when an entry is added later.
 */
export function pickIntroEntry<T extends { id: number; date: string | null; entryType?: string; content: string }>(
  entries: T[]
): T | null {
  const typed = entries.filter((e) => !e.date && e.entryType === 'trip' && hasText(e.content));
  if (typed.length === 0) return null;
  return typed.reduce((first, e) => (e.id < first.id ? e : first));
}

function nextDay(key: string): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(startKey: string, endKey: string): number {
  return Math.round((Date.parse(`${endKey}T00:00:00Z`) - Date.parse(`${startKey}T00:00:00Z`)) / DAY_MS);
}

const isDayKey = (value: string | null | undefined): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Meals worth retelling: rated highly, or ones you would order again. Best first. */
export function pickBestMeals(meals: StoryMeal[]): StoryMeal[] {
  return meals
    .filter((m) => m.orderAgain || (m.rating ?? 0) >= BEST_MEAL_RATING)
    .sort((a, b) => Number(b.orderAgain) - Number(a.orderAgain) || (b.rating ?? 0) - (a.rating ?? 0) || a.id - b.id)
    .slice(0, MAX_DAY_MEALS);
}

/** The photos to feature for a day: everything starred, else the first few. */
export function pickDayPhotos(dayPhotos: StoryPhoto[]): StoryPhoto[] {
  const starred = dayPhotos.filter((p) => p.starred);
  return (starred.length > 0 ? starred.slice(0, MAX_DAY_PHOTOS) : dayPhotos.slice(0, FALLBACK_DAY_PHOTOS));
}

export function buildTripStory(input: BuildStoryInput): TripStoryModel {
  const { resolveTz } = input;
  const photoZone = resolveTz(input.tripTimezone);

  const startKey = isDayKey(extractDatePortion(input.startDate ?? '')) ? extractDatePortion(input.startDate ?? '') : null;
  const endKey = isDayKey(extractDatePortion(input.endDate ?? '')) ? extractDatePortion(input.endDate ?? '') : null;

  const introEntry = pickIntroEntry(input.journal);
  const intro = introEntry ? { id: introEntry.id, title: introEntry.title, content: introEntry.content } : null;

  const notes = input.journal
    .filter((e) => !e.date && e.id !== introEntry?.id && hasText(e.content))
    .sort((a, b) => a.id - b.id)
    .map((e) => ({ id: e.id, title: e.title, content: e.content }));

  const journalByDay = new Map<string, StoryJournalText[]>();
  for (const entry of input.journal) {
    if (!entry.date || !hasText(entry.content)) continue;
    const key = extractDatePortion(entry.date);
    if (!isDayKey(key)) continue;
    const list = journalByDay.get(key) ?? [];
    list.push({ id: entry.id, title: entry.title, content: entry.content });
    journalByDay.set(key, list);
  }

  const photosByDay = new Map<string, StoryPhoto[]>();
  const sortedPhotos = [...input.photos].sort(
    (a, b) => (a.takenAt ?? '').localeCompare(b.takenAt ?? '') || a.id - b.id
  );
  for (const photo of sortedPhotos) {
    const key = dayKeyInTimezone(photo.takenAt, photoZone);
    if (!key) continue;
    const list = photosByDay.get(key) ?? [];
    list.push(photo);
    photosByDay.set(key, list);
  }

  const activityDay = new Map<number, string>();
  const placesByDay = new Map<string, StoryPlace[]>();
  const datedActivities = input.activities
    .map((activity) => {
      const zone = resolveTz(activity.timezone, input.tripTimezone);
      return { activity, key: dayKeyInTimezone(activity.startIso, zone) };
    })
    .filter((row): row is { activity: StoryActivityInput; key: string } => row.key !== null)
    .sort((a, b) => (a.activity.startIso ?? '').localeCompare(b.activity.startIso ?? '') || a.activity.id - b.activity.id);
  for (const { activity, key } of datedActivities) {
    activityDay.set(activity.id, key);
    if (!activity.place) continue;
    const list = placesByDay.get(key) ?? [];
    // A day often returns to the same place; the story names it once, where it first came up.
    if (!list.some((p) => p.key === activity.place?.key)) {
      list.push({ ...activity.place });
      placesByDay.set(key, list);
    }
  }

  const mealsByDay = new Map<string, StoryMeal[]>();
  for (const meal of input.meals) {
    const key = isDayKey(meal.date ? extractDatePortion(meal.date) : null)
      ? extractDatePortion(meal.date as string)
      : meal.activityId !== null
        ? activityDay.get(meal.activityId)
        : undefined;
    if (!key) continue;
    const list = mealsByDay.get(key) ?? [];
    list.push({
      id: meal.id,
      restaurantName: meal.restaurantName,
      dish: meal.dish,
      rating: meal.rating,
      orderAgain: meal.orderAgain,
    });
    mealsByDay.set(key, list);
  }

  // Every day of the trip, plus any day outside its dates that holds something.
  const keys = new Set<string>();
  if (startKey && endKey && endKey >= startKey && daysBetween(startKey, endKey) < MAX_TRIP_DAYS) {
    for (let key = startKey; key <= endKey; key = nextDay(key)) keys.add(key);
  }
  [journalByDay, photosByDay, placesByDay, mealsByDay].forEach((map) => map.forEach((_, key) => keys.add(key)));
  const orderedKeys = [...keys].sort();

  const days: StoryDay[] = orderedKeys.map((key) => {
    const inRange = !!startKey && key >= startKey && (!endKey || key <= endKey);
    const dayPhotos = photosByDay.get(key) ?? [];
    const photos = pickDayPhotos(dayPhotos);
    const journal = journalByDay.get(key) ?? [];
    return {
      key,
      number: inRange && startKey ? daysBetween(startKey, key) + 1 : null,
      dateLabel:
        formatDateOnly(key, { weekday: 'long', month: 'long', day: 'numeric' }) ?? key,
      journal,
      photos,
      photoCount: dayPhotos.length,
      places: placesByDay.get(key) ?? [],
      meals: pickBestMeals(mealsByDay.get(key) ?? []),
      hasStory: journal.length > 0 || photos.length > 0,
    };
  });

  const dayCount = startKey && endKey && endKey >= startKey ? daysBetween(startKey, endKey) + 1 : null;
  const startLabel = formatDateOnly(startKey, { month: 'short', day: 'numeric' });
  const endLabel = formatDateOnly(endKey, { month: 'short', day: 'numeric', year: 'numeric' });
  const dateRangeLabel =
    startLabel && endLabel && startKey !== endKey
      ? `${startLabel} to ${endLabel}`
      : formatDateOnly(startKey ?? endKey, { month: 'long', day: 'numeric', year: 'numeric' });

  return {
    title: input.title,
    description: hasText(input.description) ? input.description : null,
    startDate: startKey,
    endDate: endKey,
    dateRangeLabel,
    dayCountLabel: dayCount ? `${dayCount} ${dayCount === 1 ? 'day' : 'days'}` : null,
    intro,
    notes,
    days,
    storyDays: days.filter((d) => d.hasStory),
    quietDays: days.filter((d) => !d.hasStory),
    hasStarredPhotos: input.photos.some((p) => p.starred),
    photoTotal: input.photos.length,
  };
}

export type StoryPromptKind = 'intro' | 'journal' | 'stars' | 'photos';

export interface StoryPrompt {
  kind: StoryPromptKind;
  message: string;
  /** For `journal`: the first day that has places or photos but no text. */
  dayKey?: string;
}

/**
 * Gentle suggestions for an owner whose story is thin. At most three, most useful first, and none
 * for a story that is already well told.
 */
export function buildStoryPrompts(
  model: TripStoryModel,
  /** The photos could not be loaded, so what they say about photos (none, none starred) is unknown. */
  options: { photosUnavailable?: boolean } = {}
): StoryPrompt[] {
  const prompts: StoryPrompt[] = [];
  if (!model.intro) {
    prompts.push({ kind: 'intro', message: 'Add an introduction to set the scene for the whole trip.' });
  }
  const unwritten = model.days.filter((d) => d.journal.length === 0 && (d.places.length > 0 || d.photoCount > 0));
  if (unwritten.length > 0) {
    prompts.push({
      kind: 'journal',
      dayKey: unwritten[0].key,
      message:
        unwritten.length === 1
          ? '1 day has no journal entry yet. A few lines would bring it to life.'
          : `${unwritten.length} days have no journal entry yet. A few lines each would bring them to life.`,
    });
  }
  // Without the photos we cannot say there are none, or that none are starred.
  if (options.photosUnavailable) {
    // no photo prompt
  } else if (model.photoTotal === 0) {
    prompts.push({ kind: 'photos', message: 'Add photos from the trip and they will appear here, day by day.' });
  } else if (!model.hasStarredPhotos) {
    prompts.push({
      kind: 'stars',
      message: 'Star your favourite photos to choose the ones featured here. Until then each day shows a few.',
    });
  }
  return prompts.slice(0, 3);
}
