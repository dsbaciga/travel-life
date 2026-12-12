/**
 * One place that builds every link into a trip page.
 *
 * The Chronicle reads `day`, `item`, `view`, `place`, `section`, `photo`, `album` and `lens` on
 * `/trips/:id`. Types that are not a block in the day stream (photos, albums, deadlines, saved
 * links, companions) open the view that holds them.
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

/** Item types that are not a block in the day stream: each opens the view that holds it. */
export type ViewOnlyItemType = 'photo' | 'deadline' | 'link' | 'companion' | 'album';

export type TripItemType = ChronicleItemType | ViewOnlyItemType;

/** The Chronicle's browse views besides Days (`?view=`). */
export type TripView = 'places' | 'photos' | 'budget' | 'essentials';

/** The Essentials sections (`?section=`, with `view=essentials`). */
export type TripEssentialsSection =
  | 'checklists'
  | 'deadlines'
  | 'links'
  | 'companions'
  | 'emergency'
  | 'local-norms';

/** The kinds of item the whole-trip stream can be narrowed to (`?lens=`). */
export type TripLens = 'logistics' | 'activity' | 'food' | 'journal' | 'money' | 'custom';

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

export interface TripViewUrlOptions {
  /** The Essentials section to scroll to (only with `view=essentials`). */
  section?: TripEssentialsSection | null;
  /** A photo to open in the lightbox (only with `view=photos`). */
  photo?: number | string | null;
  /** An album to open (only with `view=photos`). */
  album?: number | string | null;
  /** A place to highlight (only with `view=places`). */
  place?: number | string | null;
  /** A one-shot action the view runs on arrival: `new` (places) or `upload` (photos). */
  action?: 'new' | 'upload' | null;
}

/** Link to one of the Chronicle's browse views: Places, Photos, Budget or Essentials. */
export function buildTripViewUrl(
  tripId: number | string,
  view: TripView,
  opts: TripViewUrlOptions = {}
): string {
  // `new` belongs to Places and `upload` to Photos; the other pairings mean nothing.
  const action =
    (view === 'places' && opts.action === 'new') || (view === 'photos' && opts.action === 'upload')
      ? opts.action
      : null;
  return withQuery(tripPath(tripId), [
    ['view', view],
    ['section', view === 'essentials' ? opts.section : null],
    ['photo', view === 'photos' ? opts.photo : null],
    ['album', view === 'photos' ? opts.album : null],
    ['place', view === 'places' ? opts.place : null],
    ['action', action],
  ]);
}

/** Link to the whole-trip stream narrowed to one kind of item. */
export function buildTripLensUrl(tripId: number | string, lens: TripLens): string {
  return withQuery(tripPath(tripId), [['lens', lens]]);
}

/** Link to one item (activity, leg, stay, custom item, meal, journal entry, expense, photo...). */
export function buildTripItemUrl(tripId: number | string, item: TripItemRef): string {
  switch (item.type) {
    case 'photo':
      return buildTripViewUrl(tripId, 'photos', { photo: item.id });
    case 'album':
      return buildTripViewUrl(tripId, 'photos', { album: item.id });
    case 'deadline':
      return buildTripViewUrl(tripId, 'essentials', { section: 'deadlines' });
    case 'link':
      return buildTripViewUrl(tripId, 'essentials', { section: 'links' });
    case 'companion':
      return buildTripViewUrl(tripId, 'essentials', { section: 'companions' });
    default: {
      const day = item.day && DAY_KEY.test(item.day) ? item.day : null;
      return withQuery(tripPath(tripId), [
        ['day', day],
        ['item', `${item.type}-${item.id}`],
      ]);
    }
  }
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
  return buildTripViewUrl(tripId, 'places', { place: placeId });
}

/** Link to the trip story, the read-through page of the whole trip (`/trips/:id/story`). */
export function buildTripStoryUrl(tripId: number | string): string {
  return `${tripPath(tripId)}/story`;
}

export interface TripLinkBuilders {
  itemUrl: (tripId: number | string, item: TripItemRef) => string;
  dayUrl: (tripId: number | string, day: string | null | undefined) => string;
  placeUrl: (tripId: number | string, placeId?: number | string | null) => string;
  viewUrl: (tripId: number | string, view: TripView, opts?: TripViewUrlOptions) => string;
  lensUrl: (tripId: number | string, lens: TripLens) => string;
}

/** The builders as one object, for components that take them as a dependency. */
export const tripLinks: TripLinkBuilders = {
  itemUrl: buildTripItemUrl,
  dayUrl: buildTripDayUrl,
  placeUrl: buildTripPlaceUrl,
  viewUrl: buildTripViewUrl,
  lensUrl: buildTripLensUrl,
};
