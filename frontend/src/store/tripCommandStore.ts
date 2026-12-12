import { create } from 'zustand';

import type { QuickCapturePrefill } from '../utils/quickCaptureParser';

/**
 * A request from outside the Chronicle (the ⌘K palette) to act on the open trip.
 * The Chronicle owns the composer and the selected day, so the palette posts a
 * command here and the Chronicle consumes it (see `useTripCommands`).
 */
export type TripCommand =
  | { kind: 'compose'; tripId: number; day: 'today' | number; prefill?: QuickCapturePrefill }
  | { kind: 'goto-day'; tripId: number; day: 'today' | number };

interface TripCommandState {
  /** The command waiting to be handled, or null. */
  pending: (TripCommand & { seq: number }) | null;
  post: (command: TripCommand) => void;
  clear: () => void;
}

let seq = 0;

export const useTripCommandStore = create<TripCommandState>((set) => ({
  pending: null,
  // `seq` makes two identical commands in a row distinct, so the second still fires.
  post: (command) => set({ pending: { ...command, seq: ++seq } }),
  clear: () => set({ pending: null }),
}));

export default useTripCommandStore;
