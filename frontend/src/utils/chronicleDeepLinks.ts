import { toTabId, type TabId } from '../components/trip-detail/tripDetailTabs';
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
  const hasTab = toTabId(searchParams.get('tab')) !== null;
  const isOverride = storedLayout === 'chronicle' && hasTab;
  return { isOverride, effectiveLayout: isOverride ? 'tabs' : storedLayout };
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

/** URL params with the legacy override removed, returning to the Chronicle. */
export function clearLegacyParams(current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(current);
  next.delete('tab');
  next.delete('edit');
  next.delete('photo');
  return next;
}
