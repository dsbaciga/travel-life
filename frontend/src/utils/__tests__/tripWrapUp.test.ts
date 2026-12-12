import { beforeEach, describe, expect, it } from 'vitest';
import { installMemoryLocalStorage } from '../../test/memoryStorage';
import {
  countUndismissedAlbumSuggestions,
  endedRecently,
  firstOpenStepIndex,
  hasTripEnded,
  isNudgeHidden,
  planWrapUpSteps,
  readWrapUpState,
  snoozeUntil,
  tripCountsForChecklists,
  updateWrapUpState,
  wrapUpStorageKey,
} from '../tripWrapUp';
import { TripStatus } from '../../types/trip';

const trip = (endDate: string | null, status: string = TripStatus.PLANNED, startDate = '2026-11-01T00:00:00.000Z') =>
  ({ startDate, endDate, status, archived: false }) as Parameters<typeof hasTripEnded>[0];

describe('hasTripEnded / endedRecently', () => {
  it('compares date-only keys, so the last day itself has not ended', () => {
    expect(hasTripEnded(trip('2026-12-10T00:00:00.000Z'), '2026-12-10')).toBe(false);
    expect(hasTripEnded(trip('2026-12-10T00:00:00.000Z'), '2026-12-11')).toBe(true);
  });

  it('uses the start date when there is no end date', () => {
    expect(hasTripEnded(trip(null, TripStatus.PLANNED, '2026-12-01T00:00:00.000Z'), '2026-12-05')).toBe(true);
  });

  it('has no end for a trip without dates', () => {
    expect(hasTripEnded({ startDate: null, endDate: null, status: TripStatus.PLANNED, archived: false }, '2026-12-05')).toBe(false);
  });

  it('keeps the 30-day window inclusive', () => {
    expect(endedRecently(trip('2026-11-11T00:00:00.000Z'), '2026-12-11')).toBe(true);
    expect(endedRecently(trip('2026-11-10T00:00:00.000Z'), '2026-12-11')).toBe(false);
  });

  it('ignores dream, cancelled and archived trips', () => {
    expect(hasTripEnded(trip('2026-12-01', TripStatus.DREAM), '2026-12-11')).toBe(false);
    expect(hasTripEnded(trip('2026-12-01', TripStatus.CANCELLED), '2026-12-11')).toBe(false);
    expect({ ...trip('2026-12-01'), archived: true }).toBeTruthy();
    expect(hasTripEnded({ ...trip('2026-12-01'), archived: true }, '2026-12-11')).toBe(false);
  });
});

describe('remembered state', () => {
  beforeEach(() => installMemoryLocalStorage());

  it('is per user and trip', () => {
    updateWrapUpState(1, 7, (s) => ({ ...s, dismissed: true }));
    expect(readWrapUpState(1, 7).dismissed).toBe(true);
    expect(readWrapUpState(2, 7).dismissed).toBeUndefined();
    expect(readWrapUpState(1, 8).dismissed).toBeUndefined();
  });

  it('snoozes until the time passes', () => {
    const now = 1_000_000;
    const state = { steps: {}, snoozedUntil: snoozeUntil(now) };
    expect(isNudgeHidden(state, now + 1000)).toBe(true);
    expect(isNudgeHidden(state, snoozeUntil(now) + 1)).toBe(false);
  });

  it('hides once completed or dismissed', () => {
    expect(isNudgeHidden({ steps: {}, completedAt: 5 }, 10)).toBe(true);
    expect(isNudgeHidden({ steps: {}, dismissed: true }, 10)).toBe(true);
    expect(isNudgeHidden({ steps: {} }, 10)).toBe(false);
  });

  it('survives corrupt storage', () => {
    localStorage.setItem(wrapUpStorageKey(1, 7), '{not json');
    expect(readWrapUpState(1, 7)).toEqual({ steps: {} });
    localStorage.setItem(wrapUpStorageKey(1, 7), JSON.stringify({ steps: { photos: 'bogus', albums: 'done' } }));
    expect(readWrapUpState(1, 7).steps).toEqual({ albums: 'done' });
  });
});

describe('planWrapUpSteps', () => {
  it('offers only steps with something to do and always finishes', () => {
    expect(planWrapUpSteps({})).toEqual(['finish']);
    expect(
      planWrapUpSteps({ photoMatches: 2, albumSuggestions: 0, unratedPlaces: 3, openPayments: 0, hasChecklists: true })
    ).toEqual(['photos', 'ratings', 'checklists', 'finish']);
  });

  it('resumes at the first step not yet applied or skipped', () => {
    const steps = planWrapUpSteps({ photoMatches: 1, unratedPlaces: 1, openPayments: 1 });
    expect(firstOpenStepIndex(steps, { steps: { photos: 'done', ratings: 'skipped' } })).toBe(2);
    expect(firstOpenStepIndex(steps, { steps: { photos: 'done', ratings: 'done', settle: 'done' } })).toBe(3);
  });
});

describe('helpers', () => {
  beforeEach(() => installMemoryLocalStorage());

  it('does not count album suggestions the user dismissed', () => {
    const list = [
      { type: 'date', name: 'Day 1', photoIds: [1, 2] },
      { type: 'location', name: 'Louvre', photoIds: [3] },
    ];
    localStorage.setItem('dismissed-album-suggestions-9', JSON.stringify(['date-Day 1-2']));
    expect(countUndismissedAlbumSuggestions(9, list)).toBe(1);
  });

  it('only counts Completed and In Progress trips for checklists', () => {
    expect(tripCountsForChecklists(TripStatus.COMPLETED)).toBe(true);
    expect(tripCountsForChecklists(TripStatus.PLANNED)).toBe(false);
  });
});
