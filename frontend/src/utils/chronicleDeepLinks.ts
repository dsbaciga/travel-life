import { isRetiredTabAlias, toTabId, type TabId } from '../components/trip-detail/tripDetailTabs';
import type { NavigationLayout } from '../store/navigationStore';

/**
 * The Chronicle is the default trip layout, but dozens of in-app links point
 * at the legacy tab views with `?tab=` (and `?edit=`). Those links must still
 * land on the tab content, without rewriting the stored layout preference.
 *
 * The override is transient and lives entirely in the URL: while `?tab=` is
 * present the legacy views render; clearing it returns to the stored layout.
 */
export interface LegacyOverrideState {
  /** True when a valid `?tab=` forces the legacy tab views for this visit. */
  isOverride: boolean;
  /** The layout to render: the stored one, or tabs while an override is active. */
  effectiveLayout: NavigationLayout;
}

export function resolveLegacyOverride(
  storedLayout: NavigationLayout,
  searchParams: URLSearchParams
): LegacyOverrideState {
  const rawTab = searchParams.get('tab');
  // The Day plan and Day by day tabs are gone because the Chronicle covers them: an old
  // `?tab=itinerary` or `?tab=daily` link opens the Chronicle itself, not the full editor.
  const hasTab = toTabId(rawTab) !== null && !(storedLayout === 'chronicle' && isRetiredTabAlias(rawTab));
  const isOverride = storedLayout === 'chronicle' && hasTab;
  return { isOverride, effectiveLayout: isOverride ? 'tabs' : storedLayout };
}

/**
 * Params the Chronicle reads to restore where you were: `day` (YYYY-MM-DD), `item`
 * (`<type>-<id>`), `view` (`cities`), `place` (place id) and `phase` (`plan|go|relive`).
 * They survive every tab change and every trip to the full editor and back.
 *
 * `day` is one calendar day (YYYY-MM-DD, trip-local) with the same meaning in every view: the
 * Chronicle's selected day, and the day the Timeline tab scrolls to and marks. So
 * `?tab=timeline&day=D` is both the Tabs/Sidebar day link (`buildTripDayUrl`) and a Chronicle
 * visit to Timeline, and `clearLegacyParams` (back to the Chronicle) keeps `D`. The Timeline
 * scrolls once per mount and per change of `D`; other tabs ignore it.
 */
export const CHRONICLE_STATE_PARAMS = ['day', 'item', 'view', 'place', 'phase'] as const;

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
