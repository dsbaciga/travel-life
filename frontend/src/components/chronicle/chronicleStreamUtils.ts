import type { ReactNode } from 'react';
import type { ChronicleLens } from '../../utils/dayChronicle';
import type { ChronicleUrlState, ChronicleView } from '../../utils/chronicleUrlState';
import type { ChronicleViewMode } from './ChronicleViewModeToggle';

/** The side panel's tabs. Named apart from the page's Budget and Essentials views. */
export type ContextTab = 'map' | 'inspector' | 'spend' | 'checklists';
/** What a phone shows besides a browse view: the day stream, the phase panel or the map. */
export type MobileSurface = 'stream' | 'phase' | 'map';
/** What the browse switch shows: the day stream, or one of the other views. */
export type BrowseView = 'days' | ChronicleView;
/** An option of the phone's switch: a browse view or one of the phone-only surfaces. */
export type PhoneOption = BrowseView | Exclude<MobileSurface, 'stream'>;
export type MapScope = 'day' | 'trip' | 'photos';
export type ChronicleUrlPatch = { [K in keyof ChronicleUrlState]?: ChronicleUrlState[K] };

export const CONTEXT_TABS: Array<{ value: ContextTab; label: string }> = [
  { value: 'map', label: 'Map' },
  { value: 'inspector', label: 'Details' },
  { value: 'spend', label: 'Spend' },
  { value: 'checklists', label: 'Checklists' },
];

export const MAP_SCOPES: Array<{ value: MapScope; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'trip', label: 'Trip' },
  { value: 'photos', label: 'Photos' },
];

export const BROWSE_OPTIONS: Array<{ value: BrowseView; label: string }> = [
  { value: 'days', label: 'Days' },
  { value: 'places', label: 'Places' },
  { value: 'photos', label: 'Photos' },
  { value: 'budget', label: 'Budget' },
  { value: 'essentials', label: 'Essentials' },
];

/** Essentials "Quick access" entries that are a lens on the whole trip, not a place of their own. */
export const QUICK_LENS_LINKS: Array<{ lens: ChronicleLens; label: string }> = [
  { lens: 'journal', label: 'Journal' },
  { lens: 'food', label: 'Food log' },
  { lens: 'custom', label: 'Custom' },
];

/** Where a sticky bar sits: just under the app header (and the trip's floating header). */
export const STICKY_TOP =
  'top-[calc(4rem+var(--trip-floating-header-h,0px))] sm:top-[calc(5rem+var(--trip-floating-header-h,0px))]';

/**
 * Keeps a side column of the trip page inside the window (its 6rem sticky offset plus a 1rem gap
 * below), so it scrolls by itself when the mouse is over it.
 */
export const SIDE_COLUMN_MAX_HEIGHT = 'lg:max-h-[calc(100vh-7rem-var(--trip-floating-header-h,0px))]';

/**
 * The scrolling part of a side column. The padding, cancelled by the margin, leaves room for shadows
 * and focus rings. Scrolling carries on to the page at either end on purpose: before the column has
 * stuck, its bottom is below the window and only the page can bring it up.
 */
export const SIDE_COLUMN_SCROLL =
  'lg:-mx-2 lg:overflow-y-auto lg:px-2 lg:pb-2 lg:[scrollbar-width:thin]';

/** Smooth scrolling unless the user asked for less motion. */
export function scrollBehavior(): ScrollBehavior {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
}

/** Bring a Board column into view; a column already on screen does not move. */
export function scrollBoardDayIntoView(day: string) {
  requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(`[data-board-day="${day}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: scrollBehavior() });
  });
}

/** Opening an item from outside the Board shows it in the Day view, where it opens as it normally does. */
export const boardToDay = (mode: ChronicleViewMode): ChronicleViewMode => (mode === 'board' ? 'day' : mode);

/** Stands in for the gap renderer while items are being selected. */
export const hideGapLines = (): ReactNode => null;
