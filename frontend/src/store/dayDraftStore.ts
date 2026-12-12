import { create } from 'zustand';

/** An AI-written day story the user is editing and has not saved yet. */
export interface DayDraftEntry {
  title: string;
  /** Markdown */
  body: string;
  /** True when the day had more material than fit in the prompt. */
  truncated: boolean;
}

interface DayDraftState {
  /** Unsaved drafts, keyed `${tripId}:${dayKey}`. */
  drafts: Record<string, DayDraftEntry>;
  setDraft: (tripId: number, dayKey: string, draft: DayDraftEntry) => void;
  patchDraft: (tripId: number, dayKey: string, patch: Partial<Pick<DayDraftEntry, 'title' | 'body'>>) => void;
  clearDraft: (tripId: number, dayKey: string) => void;
}

export const dayDraftKey = (tripId: number, dayKey: string): string => `${tripId}:${dayKey}`;

/**
 * Unsaved day drafts live here, not in the panel, so moving to another day (or another view)
 * does not throw an edited draft away. Leaving the page is guarded separately with
 * `useHasUnsavedDayDraft`.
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
      return { drafts: { ...state.drafts, [key]: { ...current, ...patch } } };
    }),
  clearDraft: (tripId, dayKey) =>
    set((state) => {
      const key = dayDraftKey(tripId, dayKey);
      if (!(key in state.drafts)) return state;
      const next = { ...state.drafts };
      delete next[key];
      return { drafts: next };
    }),
}));

/** True while any day of this trip holds a draft that is not saved or discarded. */
export function useHasUnsavedDayDraft(tripId: number): boolean {
  return useDayDraftStore((state) =>
    Object.keys(state.drafts).some((key) => key.startsWith(`${tripId}:`))
  );
}
