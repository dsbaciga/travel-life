import { create } from 'zustand';

/** An AI-written day story the user is editing and has not saved yet. */
export interface DayDraftEntry {
  title: string;
  /** Markdown */
  body: string;
  /** True when the day had more material than fit in the prompt. */
  truncated: boolean;
  /** True once the user has changed the title or text, so losing it loses their work. */
  edited?: boolean;
}

interface DayDraftState {
  /** Unsaved drafts, keyed `${tripId}:${dayKey}`. */
  drafts: Record<string, DayDraftEntry>;
  setDraft: (tripId: number, dayKey: string, draft: DayDraftEntry) => void;
  patchDraft: (tripId: number, dayKey: string, patch: Partial<Pick<DayDraftEntry, 'title' | 'body'>>) => void;
  clearDraft: (tripId: number, dayKey: string) => void;
  /** Drops every unsaved draft of a trip (the user chose to leave without them). */
  clearTripDrafts: (tripId: number) => void;
}

export const dayDraftKey = (tripId: number, dayKey: string): string => `${tripId}:${dayKey}`;

/**
 * Unsaved day drafts live here, not in the panel, so moving to another day (or another view)
 * does not throw an edited draft away. Leaving the page is guarded separately with
 * `useHasUnsavedDayDraft` (only for a draft the user has edited).
 */
export const useDayDraftStore = create<DayDraftState>((set) => ({
  drafts: {},
  setDraft: (tripId, dayKey, draft) =>
    set((state) => ({ drafts: { ...state.drafts, [dayDraftKey(tripId, dayKey)]: draft } })),
  patchDraft: (tripId, dayKey, patch) =>
    set((state) => {
      const key = dayDraftKey(tripId, dayKey);
      const current = state.drafts[key];
      if (!current) return state;
      return { drafts: { ...state.drafts, [key]: { ...current, ...patch, edited: true } } };
    }),
  clearDraft: (tripId, dayKey) =>
    set((state) => {
      const key = dayDraftKey(tripId, dayKey);
      if (!(key in state.drafts)) return state;
      const next = { ...state.drafts };
      delete next[key];
      return { drafts: next };
    }),
  clearTripDrafts: (tripId) =>
    set((state) => {
      const keys = Object.keys(state.drafts).filter((key) => key.startsWith(`${tripId}:`));
      if (keys.length === 0) return state;
      const next = { ...state.drafts };
      keys.forEach((key) => delete next[key]);
      return { drafts: next };
    }),
}));

/**
 * True while any day of this trip holds a draft the user has changed and not saved or discarded.
 * A draft nobody has touched is not worth stopping for: it can be written again.
 */
export function useHasUnsavedDayDraft(tripId: number): boolean {
  return useDayDraftStore((state) =>
    Object.entries(state.drafts).some(([key, draft]) => key.startsWith(`${tripId}:`) && draft.edited === true)
  );
}
