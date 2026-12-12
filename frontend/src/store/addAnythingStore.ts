import { create } from 'zustand';
import type { AddAnythingPayload } from '../utils/addAnything';

/** What the sheet opens with. Everything is optional: no prefill gives an empty sheet. */
export interface AddAnythingPrefill extends AddAnythingPayload {
  /** Pre-picks this trip (from a trip page). */
  tripId?: number;
}

interface AddAnythingState {
  isOpen: boolean;
  prefill: AddAnythingPrefill | null;
  /** Changes on every open, so the sheet resets even when opened twice in a row. */
  seq: number;
  open: (prefill?: AddAnythingPrefill) => void;
  close: () => void;
}

let seq = 0;

/**
 * The one switch for the "Add anything" sheet. Any surface (navbar, Inbox, the
 * palette, a drop or paste, a phone share) calls `open()`, optionally with
 * something to pre-fill. Nothing is sent anywhere until the user confirms in
 * the sheet. Not persisted: it holds File objects.
 */
export const useAddAnythingStore = create<AddAnythingState>((set) => ({
  isOpen: false,
  prefill: null,
  seq: 0,
  open: (prefill) => set({ isOpen: true, prefill: prefill ?? null, seq: ++seq }),
  close: () => set({ isOpen: false, prefill: null }),
}));

export default useAddAnythingStore;
