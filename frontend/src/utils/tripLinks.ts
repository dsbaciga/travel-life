import { useMemo } from 'react';
import { useNavigationStore, type NavigationLayout } from '../store/navigationStore';

/**
 * One place that builds every link into a trip page.
 *
 * The Chronicle (default layout) reads `day`, `item`, `view` and `place` on `/trips/:id`.
 * The tabs and sidebar layouts keep the older `?tab=` links. Types with no Chronicle home
 * (photos, deadlines, saved links, companions, albums) use `?tab=` in every layout.
 *
 * The builders are pure and take the layout as an argument. Components use `useTripLinks()`,
 * which binds them to the stored layout.
 */

/** Item types the Chronicle can open directly (`?item=<type>-<id>`). */
export type ChronicleItemType =
  | 'activity'
  | 'transportation'
  | 'lodging'
  | 'custom'
  | 'food'
  | 'journal'
  | 'expense';

/** Item types that have no Chronicle home and always open a tab. */
export type TabOnlyItemType = 'photo' | 'deadline' | 'link' | 'companion' | 'album';

export type TripItemType = ChronicleItemType | TabOnlyItemType;

export interface TripItemRef {
  type: TripItemType;
  id: number | string;
  /** YYYY-MM-DD, when the caller already knows the item's day. Omit when unsure. */
  day?: string | null;
}

/** Tab each Chronicle item type opens in the tabs and sidebar layouts. */
const ITEM_TABS: Record<ChronicleItemType, string> = {
  activity: 'activities',
  transportation: 'transportation',
  lodging: 'lodging',
  custom: 'custom',
  food: 'food-log',
  journal: 'journal',
  expense: 'budget',
};

const CHRONICLE_ITEM_TYPES = new Set<string>(Object.keys(ITEM_TABS));

const TAB_ONLY_TABS: Record<TabOnlyItemType, string> = {
  photo: 'photos',
  deadline: 'deadlines',
  link: 'links',
  companion: 'companions',
  album: 'photos',
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function tripPath(tripId: number | string): string {
  return `/trips/${tripId}`;
}

function withQuery(base: string, params: Array<[string, string | number | null | undefined]>): string {
  const parts = params
    .filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return parts.length > 0 ? `${base}?${parts.join('&')}` : base;
}

/** True when `type` is a type the Chronicle opens with `?item=`. */
export function isChronicleItemType(type: string): type is ChronicleItemType {
  return CHRONICLE_ITEM_TYPES.has(type);
}

/** Link to a tab. Same in every layout. */
export function buildTripTabUrl(tripId: number | string, tab: string): string {
  return withQuery(tripPath(tripId), [['tab', tab]]);
}

/** Link to one item (activity, leg, stay, custom item, meal, journal entry, expense, photo...). */
export function buildTripItemUrl(
  tripId: number | string,
  item: TripItemRef,
  layout: NavigationLayout
): string {
  if (!isChronicleItemType(item.type)) {
    const tab = TAB_ONLY_TABS[item.type];
    if (item.type === 'photo') {
      return withQuery(tripPath(tripId), [
        ['tab', tab],
        ['photo', item.id],
      ]);
    }
    return buildTripTabUrl(tripId, tab);
  }
  if (layout === 'chronicle') {
    const day = item.day && DAY_KEY.test(item.day) ? item.day : null;
    return withQuery(tripPath(tripId), [
      ['day', day],
      ['item', `${item.type}-${item.id}`],
    ]);
  }
  return withQuery(tripPath(tripId), [
    ['tab', ITEM_TABS[item.type]],
    ['edit', item.id],
  ]);
}

/**
 * Link to one day.
 *
 * Chronicle: `?day=YYYY-MM-DD` selects that day. Tabs and Sidebar: `?tab=timeline&day=YYYY-MM-DD`
 * opens the Timeline tab, which scrolls to and marks that day. `day` means the same calendar
 * day in both (see `CHRONICLE_STATE_PARAMS`), so going back to the Chronicle lands on it.
 * With no valid day the link just opens the trip.
 */
export function buildTripDayUrl(
  tripId: number | string,
  day: string | null | undefined,
  layout: NavigationLayout
): string {
  const validDay = day && DAY_KEY.test(day) ? day : null;
  if (layout === 'chronicle') {
    return withQuery(tripPath(tripId), [['day', validDay]]);
  }
  if (!validDay) return tripPath(tripId);
  return withQuery(tripPath(tripId), [
    ['tab', 'timeline'],
    ['day', validDay],
  ]);
}

/** Link to the trip's places, optionally highlighting one. */
export function buildTripPlaceUrl(
  tripId: number | string,
  placeId: number | string | null | undefined,
  layout: NavigationLayout
): string {
  if (layout === 'chronicle') {
    return withQuery(tripPath(tripId), [
      ['view', 'cities'],
      ['place', placeId],
    ]);
  }
  return withQuery(tripPath(tripId), [
    ['tab', 'cities'],
    ['highlight', placeId],
  ]);
}

export interface TripLinkBuilders {
  layout: NavigationLayout;
  itemUrl: (tripId: number | string, item: TripItemRef) => string;
  dayUrl: (tripId: number | string, day: string | null | undefined) => string;
  placeUrl: (tripId: number | string, placeId?: number | string | null) => string;
  tabUrl: (tripId: number | string, tab: string) => string;
}

/** Binds the builders to a layout. */
export function createTripLinks(layout: NavigationLayout): TripLinkBuilders {
  return {
    layout,
    itemUrl: (tripId, item) => buildTripItemUrl(tripId, item, layout),
    dayUrl: (tripId, day) => buildTripDayUrl(tripId, day, layout),
    placeUrl: (tripId, placeId) => buildTripPlaceUrl(tripId, placeId, layout),
    tabUrl: buildTripTabUrl,
  };
}

/** The builders bound to the layout stored on this device. */
export function useTripLinks(): TripLinkBuilders {
  const layout = useNavigationStore((state) => state.layout);
  return useMemo(() => createTripLinks(layout), [layout]);
}
