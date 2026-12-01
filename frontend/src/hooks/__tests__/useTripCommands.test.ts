/**
 * useTripCommands tests: the Chronicle's side of the palette's trip actions
 *
 * - UTC-001: "Add to today" selects today (when it is a trip day) and opens the composer
 * - UTC-002: "Add to day N" selects that day; "Go to day N" selects without composing
 * - UTC-003: a day past the end toasts and does nothing; a command for another trip is left alone
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { error: toastError } }));

import { useTripCommands } from '../useTripCommands';
import { useTripCommandStore } from '../../store/tripCommandStore';

const DAYS = ['2026-03-01', '2026-03-02', '2026-03-03'];

function setup(todayKey: string | null = '2026-03-02') {
  const onSelectDay = vi.fn();
  const onCompose = vi.fn();
  renderHook(() => useTripCommands({ tripId: 5, days: DAYS, todayKey, onSelectDay, onCompose }));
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

  it('UTC-003: leaves a command for another trip alone', () => {
    const { onSelectDay } = setup();
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 99, day: 1 }));
    expect(onSelectDay).not.toHaveBeenCalled();
    expect(useTripCommandStore.getState().pending).not.toBeNull();
  });
});
