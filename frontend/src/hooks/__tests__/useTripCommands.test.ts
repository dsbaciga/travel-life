/**
 * useTripCommands tests: the Chronicle's side of the palette's trip actions
 *
 * - UTC-001: "Add to today" selects today (when it is a trip day) and opens the composer
 * - UTC-002: "Add to day N" selects that day; "Go to day N" selects without composing
 * - UTC-004: days are counted from the trip's start, not from an item dated before it
 * - UTC-003: a day past the end toasts and does nothing; a command for another trip is left alone
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { error: toastError } }));

import { useTripCommands } from '../useTripCommands';
import { useTripCommandStore } from '../../store/tripCommandStore';
import { createTripDayResolver } from '../../utils/tripDayNumber';

const DAYS = ['2026-03-01', '2026-03-02', '2026-03-03'];

const dayInfo = createTripDayResolver('2026-03-01', '2026-03-03', DAYS);
const getDayNumber = (day: string) => dayInfo(day).number;

function setup(todayKey: string | null = '2026-03-02', days = DAYS) {
  const onSelectDay = vi.fn();
  const onCompose = vi.fn();
  renderHook(() => useTripCommands({ tripId: 5, days, getDayNumber, todayKey, onSelectDay, onCompose }));
  return { onSelectDay, onCompose };
}

describe('useTripCommands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useTripCommandStore.setState({ pending: null });
  });

  it('UTC-001: "Add to today" selects today and composes', () => {
    const { onSelectDay, onCompose } = setup();
    act(() => useTripCommandStore.getState().post({ kind: 'compose', tripId: 5, day: 'today' }));
    expect(onSelectDay).toHaveBeenCalledWith('2026-03-02');
    expect(onCompose).toHaveBeenCalledTimes(1);
    expect(useTripCommandStore.getState().pending).toBeNull();
  });

  it('UTC-001: falls back to the first day when today is not a trip day', () => {
    const { onSelectDay } = setup('2027-01-01');
    act(() => useTripCommandStore.getState().post({ kind: 'compose', tripId: 5, day: 'today' }));
    expect(onSelectDay).toHaveBeenCalledWith('2026-03-01');
  });

  it('UTC-002: "Add to day 3" composes on day 3; "Go to day 1" only selects', () => {
    const { onSelectDay, onCompose } = setup();
    act(() => useTripCommandStore.getState().post({ kind: 'compose', tripId: 5, day: 3 }));
    expect(onSelectDay).toHaveBeenLastCalledWith('2026-03-03');
    expect(onCompose).toHaveBeenCalledTimes(1);

    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 5, day: 1 }));
    expect(onSelectDay).toHaveBeenLastCalledWith('2026-03-01');
    expect(onCompose).toHaveBeenCalledTimes(1);
  });

  it('UTC-003: a day past the end toasts and does nothing', () => {
    const { onSelectDay, onCompose } = setup();
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 5, day: 9 }));
    expect(toastError).toHaveBeenCalledWith('This trip has 3 days.');
    expect(onSelectDay).not.toHaveBeenCalled();
    expect(onCompose).not.toHaveBeenCalled();
  });

  describe('UTC-004: with items dated before and after the trip', () => {
    const LISTED = ['2026-02-27', ...DAYS, '2026-03-05'];

    it('counts from the trip start', () => {
      const { onSelectDay } = setup('2026-03-02', LISTED);
      act(() => useTripCommandStore.getState().post({ kind: 'compose', tripId: 5, day: 3 }));
      expect(onSelectDay).toHaveBeenLastCalledWith('2026-03-03');
      act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 5, day: 1 }));
      expect(onSelectDay).toHaveBeenLastCalledWith('2026-03-01');
    });

    it('does not count the outside days as trip days', () => {
      const { onSelectDay } = setup('2026-03-02', LISTED);
      act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 5, day: 4 }));
      expect(toastError).toHaveBeenCalledWith('This trip has 3 days.');
      expect(onSelectDay).not.toHaveBeenCalled();
    });

    it('"Add to today" falls back to Day 1', () => {
      const { onSelectDay } = setup('2027-01-01', LISTED);
      act(() => useTripCommandStore.getState().post({ kind: 'compose', tripId: 5, day: 'today' }));
      expect(onSelectDay).toHaveBeenCalledWith('2026-03-01');
    });
  });

  it('UTC-003: leaves a command for another trip alone', () => {
    const { onSelectDay } = setup();
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 99, day: 1 }));
    expect(onSelectDay).not.toHaveBeenCalled();
    expect(useTripCommandStore.getState().pending).not.toBeNull();
  });
});
