import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { useTripCommandStore } from '../store/tripCommandStore';
import type { QuickCapturePrefill } from '../utils/quickCaptureParser';

interface UseTripCommandsOptions {
  tripId: number;
  /** The trip's calendar days (YYYY-MM-DD), in order. */
  days: string[];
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
export function useTripCommands({ tripId, days, todayKey, onSelectDay, onCompose }: UseTripCommandsOptions) {
  const pending = useTripCommandStore((state) => state.pending);
  const clear = useTripCommandStore((state) => state.clear);

  useEffect(() => {
    if (!pending || pending.tripId !== tripId) return;
    // Wait for the trip's days to load rather than reporting a missing day.
    if (days.length === 0) return;
    clear();

    const prefillDay = pending.kind === 'compose' ? pending.prefill?.dayKey : undefined;
    const dayKey =
      prefillDay && days.includes(prefillDay)
        ? prefillDay
        : pending.day === 'today'
          ? todayKey && days.includes(todayKey)
            ? todayKey
            : days[0]
          : days[pending.day - 1];

    if (!dayKey) {
      toast.error(`This trip has ${days.length} ${days.length === 1 ? 'day' : 'days'}.`);
      return;
    }
    onSelectDay(dayKey);
    if (pending.kind === 'compose') onCompose(pending.prefill);
  }, [pending, tripId, days, todayKey, onSelectDay, onCompose, clear]);
}

export default useTripCommands;
