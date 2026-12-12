import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { useTripCommandStore } from '../store/tripCommandStore';
import type { QuickCapturePrefill } from '../utils/quickCaptureParser';

interface UseTripCommandsOptions {
  tripId: number;
  /** The days the Chronicle lists (YYYY-MM-DD), in order. Can include days before or after the trip. */
  days: string[];
  /** The number a day carries on screen ("Day 3" is 3), or null for a day outside the trip. */
  getDayNumber: (dayKey: string) => number | null;
  /** Today in the trip's timezone, or null. */
  todayKey: string | null;
  onSelectDay: (dayKey: string) => void;
  /** Open the add-to-day composer on the day just selected, with optional quick-capture prefill. */
  onCompose: (prefill?: QuickCapturePrefill) => void;
}

/**
 * Handles commands the ⌘K palette posts for the open trip: "Add to today",
 * "Add to day N", "Go to day N", and natural-language quick-capture prefills.
 */
export function useTripCommands({
  tripId,
  days,
  getDayNumber,
  todayKey,
  onSelectDay,
  onCompose,
}: UseTripCommandsOptions) {
  const pending = useTripCommandStore((state) => state.pending);
  const clear = useTripCommandStore((state) => state.clear);

  useEffect(() => {
    if (!pending || pending.tripId !== tripId) return;
    // Wait for the trip's days to load rather than reporting a missing day.
    if (days.length === 0) return;
    clear();

    // Match the number on screen, not the place in the list: an item dated before the trip adds a
    // day ahead of Day 1.
    const dayNumbered = (n: number) => days.find((d) => getDayNumber(d) === n);

    const prefillDay = pending.kind === 'compose' ? pending.prefill?.dayKey : undefined;
    const dayKey =
      prefillDay && days.includes(prefillDay)
        ? prefillDay
        : pending.day === 'today'
          ? todayKey && days.includes(todayKey)
            ? todayKey
            : (dayNumbered(1) ?? days[0])
          : dayNumbered(pending.day);

    if (!dayKey) {
      const total = days.filter((d) => getDayNumber(d) !== null).length;
      toast.error(`This trip has ${total} ${total === 1 ? 'day' : 'days'}.`);
      return;
    }
    onSelectDay(dayKey);
    if (pending.kind === 'compose') onCompose(pending.prefill);
  }, [pending, tripId, days, getDayNumber, todayKey, onSelectDay, onCompose, clear]);
}

export default useTripCommands;
