import { addMinutesToClock } from './quickAddParse';

/**
 * How long an activity usually takes, by category name, in minutes. This is the one place the
 * composer's end-time suggestions come from when the chosen place has no visit duration of its own.
 * The names are the default activity categories; a category the user renamed or added has no entry
 * and gets no suggestion rather than a made-up one.
 */
export const DEFAULT_DURATION_MINUTES: Record<string, number> = {
  dining: 90,
  sightseeing: 120,
  cultural: 120,
  adventure: 180,
  entertainment: 150,
  shopping: 90,
  recreation: 120,
  sports: 120,
  wellness: 60,
  tour: 120,
  other: 60,
};

export type DurationSource = 'place' | 'category';

export interface SuggestedEnd {
  /** "HH:MM" end, on the same day as the start. */
  end: string;
  minutes: number;
  source: DurationSource;
}

/**
 * A suggested end time for an item that starts at `start`: the place's own visit duration when it
 * has one, else the category's default. Null when neither applies or the result would pass midnight
 * (an end on the next day is not something the form can hold).
 */
export function suggestEnd(
  start: string,
  options: { placeMinutes?: number | null; category?: string | null }
): SuggestedEnd | null {
  if (!start) return null;
  const place = options.placeMinutes;
  let minutes: number | undefined;
  let source: DurationSource = 'category';
  if (typeof place === 'number' && Number.isFinite(place) && place > 0) {
    minutes = Math.round(place);
    source = 'place';
  } else if (options.category) {
    minutes = DEFAULT_DURATION_MINUTES[options.category.trim().toLowerCase()];
  }
  if (!minutes) return null;
  const end = addMinutesToClock(start, minutes);
  return end ? { end, minutes, source } : null;
}

/** "1 h 30 min", "45 min", "2 h". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
