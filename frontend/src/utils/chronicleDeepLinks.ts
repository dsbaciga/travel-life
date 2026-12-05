import { isRetiredTabAlias, toTabId, type TabId } from '../components/trip-detail/tripDetailTabs';

/**
 * The Chronicle is the only trip layout, but dozens of in-app links point at the tab views
 * with `?tab=` (and `?edit=`). Those links open the tab view as a transient "full editor"
 * visit.
 *
 * The override lives entirely in the URL: while a valid `?tab=` is present the tab views
 * render; clearing it returns to the Chronicle.
 */
export interface LegacyOverrideState {
  /** True when a valid `?tab=` opens the tab views (the full editor) for this visit. */
  isOverride: boolean;
}

export function resolveLegacyOverride(searchParams: URLSearchParams): LegacyOverrideState {
  const rawTab = searchParams.get('tab');
  // The Day plan and Day by day tabs are gone because the Chronicle covers them: an old
  // `?tab=itinerary` or `?tab=daily` link opens the Chronicle itself, not the full editor.
  return { isOverride: toTabId(rawTab) !== null && !isRetiredTabAlias(rawTab) };
}

/**
 * Params the Chronicle reads to restore where you were: `day` (YYYY-MM-DD), `item`
 * (`<type>-<id>`), `view` (`places|photos|budget|essentials`), `place` (place id), `section` (Essentials section) and `phase` (`plan|go|relive`).
 * They survive every tab change and every trip to the full editor and back.
 *
 * `day` is one calendar day (YYYY-MM-DD, trip-local) with the same meaning in every view: the
 * Chronicle's selected day, and the day the Timeline tab scrolls to and marks. So
 * `?tab=timeline&day=D` opens the Timeline at that day, and `clearLegacyParams` (back to the
 * Chronicle) keeps `D`. The Timeline scrolls once per mount and per change of `D`; other tabs
 * ignore it.
 */
export const CHRONICLE_STATE_PARAMS = ['day', 'item', 'view', 'place', 'section', 'phase'] as const;

/** URL params for opening a tab: just `tab`, plus any Chronicle state params in `current`. */
export function buildTabParams(current: URLSearchParams, tab: TabId): URLSearchParams {
  const next = new URLSearchParams();
  next.set('tab', tab);
  for (const key of CHRONICLE_STATE_PARAMS) {
    const value = current.get(key);
    if (value != null) next.set(key, value);
  }
  return next;
}

/** URL params that open `tab` (and optionally an item to edit), keeping the rest. */
export function buildLegacyParams(
  current: URLSearchParams,
  tab: TabId,
  editId?: number
): URLSearchParams {
  const next = new URLSearchParams(current);
  next.set('tab', tab);
  if (editId != null) next.set('edit', String(editId));
  else next.delete('edit');
  return next;
}

/**
 * URL params with the legacy override removed, returning to the Chronicle. Keeps the
 * Chronicle state params and drops the one-shot `highlight` and `action` leftovers.
 */
export function clearLegacyParams(current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(current);
  next.delete('tab');
  next.delete('edit');
  next.delete('photo');
  next.delete('highlight');
  next.delete('action');
  return next;
}
