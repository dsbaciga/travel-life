/**
 * One place that builds every link into a trip page.
 *
 * The Chronicle reads `day`, `item`, `view` and `place` on `/trips/:id`. Types with no
 * Chronicle home (photos, deadlines, saved links, companions, albums) use `?tab=`, which
 * opens that view in the full editor for the visit.
 *
 * The builders are pure. Components that want them as one object use `tripLinks`.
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

/** Keyed by the type so the set below cannot drift from `ChronicleItemType`. */
const CHRONICLE_ITEM_KEYS: Record<ChronicleItemType, true> = {
  activity: true,
  transportation: true,
  lodging: true,
  custom: true,
  food: true,
  journal: true,
  expense: true,
};

const CHRONICLE_ITEM_TYPES = new Set<string>(Object.keys(CHRONICLE_ITEM_KEYS));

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

/** Link to a tab (opens that view in the full editor for the visit). */
export function buildTripTabUrl(tripId: number | string, tab: string): string {
  return withQuery(tripPath(tripId), [['tab', tab]]);
}

/** Link to one item (activity, leg, stay, custom item, meal, journal entry, expense, photo...). */
export function buildTripItemUrl(tripId: number | string, item: TripItemRef): string {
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
  const day = item.day && DAY_KEY.test(item.day) ? item.day : null;
  return withQuery(tripPath(tripId), [
    ['day', day],
    ['item', `${item.type}-${item.id}`],
  ]);
}

/**
 * Link to one day: `?day=YYYY-MM-DD` selects that day in the Chronicle. With no valid day
 * the link just opens the trip.
 */
export function buildTripDayUrl(tripId: number | string, day: string | null | undefined): string {
  const validDay = day && DAY_KEY.test(day) ? day : null;
  return withQuery(tripPath(tripId), [['day', validDay]]);
}

/** Link to the trip's places, optionally highlighting one. */
export function buildTripPlaceUrl(
  tripId: number | string,
  placeId: number | string | null | undefined
): string {
  return withQuery(tripPath(tripId), [
    ['view', 'places'],
    ['place', placeId],
  ]);
}

export interface TripLinkBuilders {
  itemUrl: (tripId: number | string, item: TripItemRef) => string;
  dayUrl: (tripId: number | string, day: string | null | undefined) => string;
  placeUrl: (tripId: number | string, placeId?: number | string | null) => string;
  tabUrl: (tripId: number | string, tab: string) => string;
}

/** The builders as one object, for components that take them as a dependency. */
export const tripLinks: TripLinkBuilders = {
  itemUrl: buildTripItemUrl,
  dayUrl: buildTripDayUrl,
  placeUrl: buildTripPlaceUrl,
  tabUrl: buildTripTabUrl,
};
