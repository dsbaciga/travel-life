import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { deriveDefaultTripPhase, useTripPhase } from '../useTripPhase';
import { useAuthStore } from '../../store/authStore';
import { TripStatus } from '../../types/trip';

const trip = {
  id: 1,
  status: TripStatus.PLANNING,
  startDate: '2026-03-10',
  endDate: '2026-03-12',
  timezone: null,
};

describe('deriveDefaultTripPhase', () => {
  it('measures "today" in the given timezone, not the machine zone', () => {
    // 2026-03-12T20:00Z is still the 12th in New York but already the 13th in Tokyo.
    const now = new Date('2026-03-12T20:00:00.000Z');
    expect(deriveDefaultTripPhase(trip, now, 'America/New_York')).toBe('go');
    expect(deriveDefaultTripPhase({ ...trip, status: TripStatus.PLANNED }, now, 'Asia/Tokyo')).toBe('relive');
  });

  it('is go during the window and plan before it', () => {
    expect(deriveDefaultTripPhase(trip, new Date('2026-03-11T12:00:00.000Z'), 'UTC')).toBe('go');
    expect(deriveDefaultTripPhase(trip, new Date('2026-03-01T12:00:00.000Z'), 'UTC')).toBe('plan');
  });
});

describe('useTripPhase', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-12T20:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    useAuthStore.setState({ user: null });
  });

  it('uses the signed-in user timezone when the trip has none', () => {
    useAuthStore.setState({ user: { id: 1, timezone: 'America/New_York' } as never });
    const { result: newYork } = renderHook(() => useTripPhase({ ...trip, status: TripStatus.PLANNED }));
    expect(newYork.current.phase).toBe('go');

    useAuthStore.setState({ user: { id: 1, timezone: 'Asia/Tokyo' } as never });
    const { result: tokyo } = renderHook(() => useTripPhase({ ...trip, status: TripStatus.PLANNED }));
    expect(tokyo.current.phase).toBe('relive');
  });

  it('prefers the trip timezone over the user timezone', () => {
    useAuthStore.setState({ user: { id: 1, timezone: 'Asia/Tokyo' } as never });
    const { result } = renderHook(() =>
      useTripPhase({ ...trip, status: TripStatus.PLANNED, timezone: 'America/New_York' })
    );
    expect(result.current.phase).toBe('go');
  });

  it('can keep the override outside the hook, and passes the automatic phase along', () => {
    const onChange = vi.fn();
    const { result, rerender } = renderHook(
      ({ value }) => useTripPhase({ ...trip, status: TripStatus.PLANNED }, { value, onChange }),
      { initialProps: { value: null as 'plan' | 'go' | 'relive' | null } }
    );
    expect(result.current.phase).toBe('go');
    expect(result.current.isOverridden).toBe(false);

    result.current.setPhase('relive');
    expect(onChange).toHaveBeenCalledWith('relive', 'go');
    // The hook does not hold the choice itself.
    expect(result.current.phase).toBe('go');

    rerender({ value: 'relive' });
    expect(result.current.phase).toBe('relive');
    expect(result.current.isOverridden).toBe(true);
  });
});
