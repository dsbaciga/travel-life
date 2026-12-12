/**
 * Pure helpers for the "Wrap up this trip" flow: when a trip counts as ended, what the nudge
 * remembers per user and trip (in localStorage), and which steps the flow offers.
 *
 * Trip start and end are date-only values, so "ended" is decided on calendar-day keys
 * (YYYY-MM-DD) compared with today's key in the trip's time zone, never on instants.
 */
import { TripStatus, type Trip } from '../types/trip';

/** How long after a trip's last day the Dashboard keeps nudging. */
export const WRAP_UP_WINDOW_DAYS = 30;

/** How long "Remind me later" stays quiet. */
export const WRAP_UP_SNOOZE_DAYS = 3;

export type WrapUpStepId = 'photos' | 'albums' | 'ratings' | 'settle' | 'checklists' | 'finish';

/** The order the steps are offered in. */
export const WRAP_UP_STEP_ORDER: readonly WrapUpStepId[] = [
  'photos',
  'albums',
  'ratings',
  'settle',
  'checklists',
  'finish',
];

const DAY_MS = 86_400_000;

type TripDates = Pick<Trip, 'startDate' | 'endDate'>;

/** The YYYY-MM-DD part of a date-only value, or null when it is empty or malformed. */
function dayKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const key = value.split('T')[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

/** The trip's last day (its end date, else its start date), as YYYY-MM-DD. Null when it has no dates. */
export function tripLastDayKey(trip: TripDates): string | null {
  return dayKey(trip.endDate) ?? dayKey(trip.startDate);
}

/** Whole calendar days from `fromKey` to `toKey` (both YYYY-MM-DD). */
function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / DAY_MS);
}

/** Dream and Cancelled trips are never wrapped up. */
function isWrappable(trip: Pick<Trip, 'status' | 'archived'>): boolean {
  return trip.status !== TripStatus.DREAM && trip.status !== TripStatus.CANCELLED && !trip.archived;
}

/**
 * Whether the trip's last day is before today. `todayKey` is today's calendar day in the trip's
 * zone (`dayKeyInTimezone(now, resolveTz(trip.timezone))`).
 */
export function hasTripEnded(trip: TripDates & Pick<Trip, 'status' | 'archived'>, todayKey: string): boolean {
  if (!isWrappable(trip)) return false;
  const last = tripLastDayKey(trip);
  return last !== null && last < todayKey;
}

/** Whether the trip ended within the last `windowDays` days (today excluded: it ends today, not before). */
export function endedRecently(
  trip: TripDates & Pick<Trip, 'status' | 'archived'>,
  todayKey: string,
  windowDays: number = WRAP_UP_WINDOW_DAYS
): boolean {
  if (!hasTripEnded(trip, todayKey)) return false;
  const last = tripLastDayKey(trip);
  return last !== null && daysBetween(last, todayKey) <= windowDays;
}

/** What is remembered about one trip's wrap-up, for one user, on this device. */
export interface WrapUpState {
  /** "Remind me later": the nudge stays quiet until this time (ms since epoch). */
  snoozedUntil?: number;
  /** "Don't ask again": the nudge never shows. The flow can still be opened by hand. */
  dismissed?: boolean;
  /** The user reached the end of the flow. */
  completedAt?: number;
  /** Steps already applied or skipped, so reopening resumes after them. */
  steps: Partial<Record<WrapUpStepId, 'done' | 'skipped'>>;
}

const EMPTY_STATE: WrapUpState = { steps: {} };

/** Per user and trip, so another account on the same browser has its own answers. */
export function wrapUpStorageKey(userId: number | string, tripId: number): string {
  return `travel-life:trip-wrap-up:${userId}:${tripId}`;
}

export function readWrapUpState(userId: number | string, tripId: number): WrapUpState {
  try {
    const raw = localStorage.getItem(wrapUpStorageKey(userId, tripId));
    if (!raw) return { steps: {} };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { steps: {} };
    const record = parsed as Partial<WrapUpState>;
    const steps: WrapUpState['steps'] = {};
    for (const id of WRAP_UP_STEP_ORDER) {
      const value = record.steps?.[id];
      if (value === 'done' || value === 'skipped') steps[id] = value;
    }
    return {
      snoozedUntil: typeof record.snoozedUntil === 'number' ? record.snoozedUntil : undefined,
      dismissed: record.dismissed === true ? true : undefined,
      completedAt: typeof record.completedAt === 'number' ? record.completedAt : undefined,
      steps,
    };
  } catch {
    return { ...EMPTY_STATE, steps: {} };
  }
}

export function writeWrapUpState(userId: number | string, tripId: number, state: WrapUpState): void {
  try {
    localStorage.setItem(wrapUpStorageKey(userId, tripId), JSON.stringify(state));
  } catch {
    // Storage full or blocked: the nudge may come back, which is harmless.
  }
}

/** Reads, changes and saves one trip's state; returns the new state. */
export function updateWrapUpState(
  userId: number | string,
  tripId: number,
  change: (state: WrapUpState) => WrapUpState
): WrapUpState {
  const next = change(readWrapUpState(userId, tripId));
  writeWrapUpState(userId, tripId, next);
  return next;
}

/** Whether the Dashboard card should stay out of the way for this trip right now. */
export function isNudgeHidden(state: WrapUpState, now: number): boolean {
  if (state.dismissed || state.completedAt !== undefined) return true;
  return state.snoozedUntil !== undefined && state.snoozedUntil > now;
}

export function snoozeUntil(now: number, days: number = WRAP_UP_SNOOZE_DAYS): number {
  return now + days * DAY_MS;
}

/** The first step in `steps` the user has not already applied or skipped; the last one when all are handled. */
export function firstOpenStepIndex(steps: readonly WrapUpStepId[], state: WrapUpState): number {
  const index = steps.findIndex((id) => id !== 'finish' && state.steps[id] === undefined);
  return index === -1 ? Math.max(0, steps.length - 1) : index;
}

/** What each step has to do, as found by the queries. `undefined` means unknown or failed: leave the step out. */
export interface WrapUpAvailability {
  photoMatches?: number;
  albumSuggestions?: number;
  unratedPlaces?: number;
  openPayments?: number;
  /** The user owns the trip and has default checklists. */
  hasChecklists?: boolean;
}

/** The steps to offer, in order. Each appears only when it has something to do; Finish always closes the flow. */
export function planWrapUpSteps(availability: WrapUpAvailability): WrapUpStepId[] {
  const steps: WrapUpStepId[] = [];
  if ((availability.photoMatches ?? 0) > 0) steps.push('photos');
  if ((availability.albumSuggestions ?? 0) > 0) steps.push('albums');
  if ((availability.unratedPlaces ?? 0) > 0) steps.push('ratings');
  if ((availability.openPayments ?? 0) > 0) steps.push('settle');
  if (availability.hasChecklists) steps.push('checklists');
  steps.push('finish');
  return steps;
}

/**
 * The key and shape AlbumSuggestions uses to remember dismissed suggestions. Mirrored here so the
 * flow does not offer a step whose list AlbumSuggestions would render empty; keep the two in sync.
 */
export function countUndismissedAlbumSuggestions(
  tripId: number,
  suggestions: ReadonlyArray<{ type: string; name: string; photoIds: readonly number[] }>
): number {
  let dismissed = new Set<string>();
  try {
    const stored = localStorage.getItem(`dismissed-album-suggestions-${tripId}`);
    if (stored) dismissed = new Set(JSON.parse(stored) as string[]);
  } catch {
    dismissed = new Set();
  }
  return suggestions.filter((s) => !dismissed.has(`${s.type}-${s.name}-${s.photoIds.length}`)).length;
}

/** Default checklists the "auto-check" action fills from trips. */
const AUTO_CHECK_TYPES = new Set(['airports', 'countries', 'cities', 'us_states']);

export function hasAutoCheckChecklists(checklists: ReadonlyArray<{ type: string }>): boolean {
  return checklists.some((c) => AUTO_CHECK_TYPES.has(c.type));
}

/** Auto-check only counts trips with these statuses. */
export function tripCountsForChecklists(status: Trip['status']): boolean {
  return status === TripStatus.COMPLETED || status === TripStatus.IN_PROGRESS;
}

/** The sentence reported after the auto-check ran, as the Checklists page words it. */
export function describeAutoCheckResult(result: { updated: number; added: number }): string {
  let message = `Checked off ${result.updated} item${result.updated === 1 ? '' : 's'} from your trips.`;
  if (result.added > 0) {
    message += ` Added ${result.added} new airport${result.added === 1 ? '' : 's'} from your trips to the Airports list.`;
  }
  return message;
}
